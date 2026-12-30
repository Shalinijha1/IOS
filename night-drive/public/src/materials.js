// All PBR materials. The values live in models/materials.json, which the Blender
// script reads too. Every material there has its own roughness.
//
// Two kinds of material come out of it:
//  - single(name): a normal MeshPhysicalMaterial, used for the car you follow.
//  - baked(): ONE MeshPhysicalMaterial for a whole model. Color, roughness, metalness,
//    clearcoat and glow are stored in the model's points. So a parked car with paint,
//    glass, rubber and chrome still needs only one draw call.
import * as THREE from 'three';
import { FOG, HAZE_END, HAZE_START, LAMP_LIGHT_X, LAMP_LIGHT_Y, LAMP_SPACING, SHADOW_REACH } from './config.js';

export let surfaces = {};
export async function loadSurfaces() {
  const answer = await fetch('./models/materials.json');
  if (!answer.ok) throw new Error('materials.json is missing');
  surfaces = await answer.json();
}

// Values that change every frame, shared by all materials.
export const shared = {
  uScroll: { value: 0 }, // road metre at z = 0, wrapped
  uCamWorld: { value: new THREE.Matrix4() },
  uLampColor: { value: new THREE.Color() },
  uGlow: { value: 1 }, // strength of everything that gives light
  uHazeMap: { value: null }, // small, blurred copy of the sky
  uHaze: { value: new THREE.Vector2(0, 1) }, // how far the sky is turned, and its brightness
  uCanal: { value: 1e6 }, // where the canal is (z): no street lamp hangs there
  tMirror: { value: null }, // the road's reflection
  uMirrorMatrix: { value: new THREE.Matrix4() },
  uMirrorSize: { value: new THREE.Vector2(4, 4) },
};

export const worldPars = /* glsl */ `
uniform float uScroll;
uniform mat4 uCamWorld;
uniform vec3 uLampColor;
uniform float uGlow;
uniform sampler2D uHazeMap;
uniform vec2 uHaze;
uniform float uCanal;
// Shadows end softly where the shadow area ends.
float softEnd(float shadow) {
  return mix(shadow, 1.0, smoothstep(${(SHADOW_REACH * 0.7).toFixed(1)}, ${(SHADOW_REACH * 0.97).toFixed(1)}, 1.0 / gl_FragCoord.w));
}
`;

// Real light from the street lamps. The lamps stand at fixed distances, so each pixel can
// work out its four nearest lamps by itself. That gives endless lamps at a fixed cost.
const lampLight = /* glsl */ `
${THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\( directionalShadowMap\[ i \].*?vDirectionalShadowCoord\[ i \] \)/, 'softEnd( $& )')}
{
  vec3 wp = (uCamWorld * vec4(-vViewPosition, 1.0)).xyz;
  float at = (uScroll - wp.z) / ${LAMP_SPACING.toFixed(5)};
  float near = fract(at) - 0.5;
  for (int i = 0; i < 4; i++) {
    float along = (i < 2 ? near : near - (near < 0.0 ? -1.0 : 1.0));
    float side = (i == 0 || i == 2) ? -1.0 : 1.0;
    vec3 toLamp = vec3(side * ${LAMP_LIGHT_X.toFixed(3)} - wp.x, ${LAMP_LIGHT_Y.toFixed(3)} - wp.y, along * ${LAMP_SPACING.toFixed(5)});
    float d2 = max(dot(toLamp, toLamp), 0.25);
    vec3 dir = toLamp / sqrt(d2);
    float fade = 1.0 - along * along;
    float strength = fade * fade * smoothstep(0.05, 0.75, dir.y) / d2;
    if (abs(wp.z + toLamp.z - uCanal) < 3.0) continue;
    if (strength < 0.00004) continue; // too weak to see: save the work
    IncidentLight lamp;
    lamp.color = uLampColor * strength;
    lamp.direction = (viewMatrix * vec4(dir, 0.0)).xyz;
    lamp.visible = true;
    RE_Direct(lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
}`;

// Light fog, and far things fade into the sky behind them. The alpha channel is not used for
// see-through here. It carries two marks: 0 to 1 says "this gives light", so the bloom touches
// nothing else. Below zero (-1 to -2) says the same, plus "keep this sharp" for the motion blur.
const hazeAndGlow = (sharp) => /* glsl */ `
{
  vec3 toPixel = (uCamWorld * vec4(-vViewPosition, 0.0)).xyz;
  float haze = smoothstep(${HAZE_START.toFixed(1)}, ${HAZE_END.toFixed(1)}, vViewPosition.z);
  haze = haze * (2.0 - haze);
  haze = 1.0 - (1.0 - haze) * exp(-${FOG} * vViewPosition.z);
  vec3 way = normalize(toPixel);
  vec2 hazeUv = vec2((atan(way.z, way.x) + uHaze.x) * 0.15915494 + 0.5, asin(clamp(way.y, 0.012, 1.0)) * 0.31830989 + 0.5);
  outgoingLight = mix(outgoingLight, texture2D(uHazeMap, hazeUv).rgb * uHaze.y, haze);
}
#include <opaque_fragment>
gl_FragColor.a = smoothstep(0.02, 0.2, max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)));
if (${sharp}) gl_FragColor.a = -1.0 - gl_FragColor.a;`;

export function addLampLight(shader, sharp = 'false') {
  Object.assign(shader.uniforms, shared);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_fragment_begin>', lampLight)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uGlow;')
    .replace('#include <opaque_fragment>', hazeAndGlow(sharp));
}

// Hides the repeat of a texture ("hex tiling"). The surface is covered with triangles whose
// corners each use another random part of the texture, and the three parts blend softly.
// wrapY: after how many metres the random choice starts again (0 = never).
export const noRepeat = /* glsl */ `
vec2 nrHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
vec4 noRepeat(sampler2D map, vec2 m, vec2 dx, vec2 dy, float size, float cell, float wrapY, float snap, float seed) {
  vec2 p = vec2(m.y / cell + 0.5 * m.x / cell, m.x / cell);
  vec2 base = floor(p), f = fract(p);
  bool lower = f.x + f.y < 1.0;
  vec2 a = lower ? base : base + 1.0;
  vec2 b = base + vec2(1.0, 0.0), c = base + vec2(0.0, 1.0);
  vec3 w = lower ? vec3(1.0 - f.x - f.y, f.x, f.y) : vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x);
  if (wrapY > 0.0) {
    float n = floor(wrapY / cell + 0.5);
    a.x = mod(a.x, n); b.x = mod(b.x, n); c.x = mod(c.x, n);
  }
  w = w * w * w; w = w * w; w /= w.x + w.y + w.z;
  w = max(w - 0.03, 0.0); w /= w.x + w.y + w.z; // most pixels then need only one or two parts
  vec2 oa = nrHash(a + seed), ob = nrHash(b + seed), oc = nrHash(c + seed);
  if (snap > 0.0) { oa = floor(oa * snap) / snap; ob = floor(ob * snap) / snap; oc = floor(oc * snap) / snap; }
  vec2 uv = m / size; dx /= size; dy /= size;
  vec4 sum = vec4(0.0);
  if (w.x > 0.0) sum += textureGrad(map, uv + oa, dx, dy) * w.x;
  if (w.y > 0.0) sum += textureGrad(map, uv + ob, dx, dy) * w.y;
  if (w.z > 0.0) sum += textureGrad(map, uv + oc, dx, dy) * w.z;
  return sum;
}`;

// sharp: the motion blur leaves it alone, because it moves along with you.
export function single(name, sharp = false) {
  const s = surfaces[name];
  if (!s) throw new Error(`Unknown material: ${name}`);
  const material = new THREE.MeshPhysicalMaterial({
    name,
    color: s.color,
    roughness: s.roughness,
    metalness: s.metalness,
    clearcoat: s.clearcoat ?? 0,
    clearcoatRoughness: 0.04,
  });
  if (s.glow) material.emissive.set(s.glow).multiplyScalar(s.glowStrength);
  material.onBeforeCompile = (shader) => {
    addLampLight(shader, String(sharp));
    shader.fragmentShader = worldPars + shader.fragmentShader;
  };
  material.customProgramCacheKey = () => `single-${sharp}`;
  return material;
}

// options.wallMap: normal map for the walls. options.clearcoat: only the cars need it.
export function baked({ clearcoat = false, wallMap = null, doubleSide = false } = {}) {
  const material = new THREE.MeshPhysicalMaterial({
    clearcoat: clearcoat ? 1 : 0,
    clearcoatRoughness: 0.04,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  const walls = Boolean(wallMap);
  material.onBeforeCompile = (shader) => {
    addLampLight(shader, 'vGlow.w > 0.5');
    if (walls) shader.uniforms.wallNormalMap = { value: wallMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aBase;    // color, and how much the instance color tints it
        attribute vec4 aSurface; // roughness, metalness, clearcoat, is it a wall
        attribute vec4 aGlow;    // light it gives, and does it stay sharp in the motion blur
        varying vec4 vBase; varying vec4 vSurface; varying vec4 vGlow;
        ${walls ? 'varying vec3 vModel; varying vec3 vModelNormal; varying vec2 vShift; varying vec3 vAxisX; varying vec3 vAxisZ;' : ''}`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vBase = aBase; vSurface = aSurface; vGlow = aGlow;
        ${walls ? /* glsl */ `
        vModel = position * vec3(1.0, length(instanceMatrix[1].xyz), 1.0);
        vModelNormal = normal;
        vShift = vec2(gl_InstanceID % 61, gl_InstanceID % 53) * 7.31;
        vAxisX = normalMatrix * normalize(instanceMatrix[0].xyz);
        vAxisZ = normalMatrix * normalize(instanceMatrix[2].xyz);` : ''}`);
    shader.fragmentShader = worldPars + noRepeat + /* glsl */ `
      varying vec4 vBase; varying vec4 vSurface; varying vec4 vGlow;
      ${walls ? 'uniform sampler2D wallNormalMap; varying vec3 vModel; varying vec3 vModelNormal; varying vec2 vShift; varying vec3 vAxisX; varying vec3 vAxisZ;' : ''}
      ` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 tint = mix(vec3(1.0), vColor.rgb, vBase.a);
        diffuseColor.rgb = vBase.rgb * tint;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vGlow.rgb * tint;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        ${clearcoat ? 'material.clearcoat = vSurface.z;' : ''}`);
    if (walls) {
      shader.fragmentShader = shader.fragmentShader
        // The map is laid on the wall from the front, the side or the top, whichever faces it.
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          {
            vec3 px = dFdx(vModel), py = dFdy(vModel), an = abs(vModelNormal);
            vec2 m, dx, dy; vec3 T, B;
            vec3 up = normalize(cross(vAxisZ, vAxisX));
            if (an.z >= an.x && an.z >= an.y) { m = vModel.xy; dx = px.xy; dy = py.xy; T = vAxisX; B = up; }
            else if (an.x >= an.y) { m = vModel.zy; dx = px.zy; dy = py.zy; T = vAxisZ; B = up; }
            else { m = vModel.xz; dx = px.xz; dy = py.xz; T = vAxisX; B = vAxisZ; }
            float far = smoothstep(90.0, 140.0, vViewPosition.z); // too small to see from there
            vec4 wallTex = vec4(0.5);
            if (far < 1.0 && vSurface.w > 0.0) wallTex = mix(noRepeat(wallNormalMap, m + vShift, dx, dy, 3.0, 2.0, 0.0, 0.0, 5.0), wallTex, far);
            vec2 slope = (wallTex.xy * 2.0 - 1.0) * vSurface.w;
            normal = normalize(normal + (T * slope.x + B * slope.y) * 0.9);
            diffuseColor.rgb *= mix(1.0, 0.62 + 0.76 * wallTex.z, vSurface.w);
          }`);
    }
  };
  material.customProgramCacheKey = () => `baked-${clearcoat}-${walls}`;
  return material;
}
