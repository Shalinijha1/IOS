// Road, sidewalks, beach and ocean. These strips stay still; only their pattern slides by.
import * as THREE from 'three';
import { CANAL_HALF, SIDEWALK_TOP, WATER, WRAP } from './config.js';
import { addLampLight, noRepeat, surfaces, worldPars } from './materials.js';

const LENGTH = 1000;
const DEEP = 4; // the strips are thick, so the canal has walls

const patterns = {
  road: /* glsl */ `
    vec4 grain = noRepeat(mapA, m, dx, dy, 2.5, 2.0, ${WRAP.toFixed(1)}, 0.0, 1.0);
    vec4 damage = noRepeat(mapB, m, dx, dy, 16.0, 8.0, ${WRAP.toFixed(1)}, 0.0, 9.0);
    slope = (grain.xy * 2.0 - 1.0) * 1.5 + (damage.xy * 2.0 - 1.0) * 1.1;
    float tone = (0.1 + 1.95 * grain.z) * (damage.z / 0.62);
    // Tyres polish the lanes a little.
    float lane = abs(abs(abs(m.x) - 1.75) - 0.75);
    float polished = (1.0 - smoothstep(0.1, 0.45, lane)) * step(abs(m.x), 3.5);
    diffuseColor.rgb *= tone * (1.0 - 0.13 * polished) * (0.86 + 0.28 * broad);
    groundRoughness += (damage.w - 0.5) * 0.6 - 0.07 * polished;

    // Painted lines, worn off where the grain is deep.
    float line = band(abs(m.x), 0.0, 0.07);
    float dash = band(abs(mod(m.y, 10.0) - 5.0), 0.0, 2.0);
    line = max(line, band(abs(abs(m.x) - 3.5), 0.0, 0.065) * step(4.0, 9.0) * dash);
    line = max(line, band(abs(abs(m.x) - 6.88), 0.0, 0.05));
    float worn = smoothstep(0.24, 0.5, grain.z + 0.25 * broad) * smoothstep(0.25, 0.5, damage.z);
    line *= mix(0.55, 0.95, worn);
    diffuseColor.rgb = mix(diffuseColor.rgb, paintColor, line);
    groundRoughness = mix(groundRoughness, paintRoughness, line);
    slope *= 1.0 - 0.45 * line;

    // It has just rained. The puddle map says how deep the road lies; water collects in the
    // deep places, a little more in the wheel tracks and along the kerbs.
    float deep = noRepeat(mapC, m, dx, dy, 20.0, 16.0, ${WRAP.toFixed(1)}, 0.0, 21.0).r;
    deep += 0.05 * polished + 0.13 * smoothstep(5.6, 6.9, abs(m.x)) - 0.05 * (grain.z - 0.4);
    puddle = uPuddles < 0.0 ? 0.0 : max(smoothstep(0.60, 0.635, deep), uPuddles);
    float damp = smoothstep(0.36, 0.61, deep); // still wet around the puddles
    diffuseColor.rgb *= mix(0.66, 0.4, max(damp * 0.7, puddle));
    groundRoughness = mix(groundRoughness * mix(0.78, 0.6, damp), 0.07, puddle);
    slope *= mix(1.0 - 0.3 * damp, 0.02, puddle);`,
  sidewalk: /* glsl */ `
    vec4 slabs = noRepeat(mapA, m, dx, dy, 8.0, 6.25, ${WRAP.toFixed(1)}, 5.0, 3.0);
    slope = (slabs.xy * 2.0 - 1.0) * 1.1;
    diffuseColor.rgb *= 1.35 * slabs.z * (0.82 + 0.36 * broad); // dark from the rain
    groundRoughness *= 0.62 + 0.3 * broad;`,
  sand: /* glsl */ `
    vec4 grain = noRepeat(mapA, m, dx, dy, 2.5, 2.0, ${WRAP.toFixed(1)}, 0.0, 6.0);
    slope = (grain.xy * 2.0 - 1.0) * 0.5;
    diffuseColor.rgb *= 0.85 + 0.3 * broad;`,
  plain: '',
  water: /* glsl */ `
    // Small waves, calmer far away so they do not flicker.
    vec2 w = m * 0.9 + 60.0;
    float e = 0.35, h0 = value(w, ${(WRAP * 0.9).toFixed(1)}) + 0.5 * value(w * 2.0 + 7.0, ${(WRAP * 1.8).toFixed(1)});
    float hx = value(w + vec2(e, 0.0), ${(WRAP * 0.9).toFixed(1)}) + 0.5 * value(w * 2.0 + 7.0 + vec2(2.0 * e, 0.0), ${(WRAP * 1.8).toFixed(1)});
    float hy = value(w + vec2(0.0, e), ${(WRAP * 0.9).toFixed(1)}) + 0.5 * value(w * 2.0 + 7.0 + vec2(0.0, 2.0 * e), ${(WRAP * 1.8).toFixed(1)});
    slope = vec2(h0 - hx, h0 - hy) * 0.32 * exp(-vViewPosition.z * 0.02);`,
};

// The reflection in the road. mirror.js drew it with a mirrored camera; here it is looked up
// at the right place, blurred by the roughness, and mixed in as strongly as water would.
const wetRoad = /* glsl */ `
  #include <lights_fragment_end>
  if (upright.y > 0.9) {
    vec3 eyeWay = (uCamWorld * vec4(normalize(vViewPosition), 0.0)).xyz;
    float facing = clamp(eyeWay.y, 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
    // Uneven asphalt tilts the reflection a little; still water does not.
    vec4 found = uMirrorMatrix * vec4(groundAt + vec3(slope.x, 0.0, -slope.y) * mix(0.10, 0.03, puddle) * min(vViewPosition.z * 0.1, 1.0), 1.0);
    vec2 at = found.xy / found.w;
    // The rougher, the wider the blur. On wet asphalt it is much longer than wide.
    float spread = mix(0.005 + 0.032 * roughnessFactor, 0.0, puddle);
    vec3 mirrored = vec3(0.0);
    if (puddle > 0.99) mirrored = textureLod(tMirror, at, 0.0).rgb;
    else {
      float level = log2(max(spread * uMirrorSize.y * 0.9, 1.0)), sum = 0.0;
      for (int i = -3; i <= 3; i++) {
        float w = exp(-float(i * i) * 0.22);
        mirrored += textureLod(tMirror, at + vec2(0.0, float(i) * spread * 1.15), level).rgb * w;
        sum += w;
      }
      mirrored = mix(mirrored / sum, textureLod(tMirror, at, 0.0).rgb, puddle);
    }
    // The mirror replaces the general reflections, so nothing is counted twice.
    reflectedLight.indirectSpecular = mirrored * fresnel * mix(1.35, 2.7, puddle);
    reflectedLight.directSpecular *= 0.3 * (1.0 - puddle);
  }`;

function groundMaterial(name, pattern, mapA = null, mapB = null, mapC = null) {
  const s = surfaces[name], paint = surfaces.road_paint;
  const material = new THREE.MeshPhysicalMaterial({ name, color: s.color, roughness: s.roughness, metalness: s.metalness });
  material.userData.puddles = { value: 0 }; // for the tests: 1 = one big puddle, -1 = none
  material.onBeforeCompile = (shader) => {
    addLampLight(shader);
    Object.assign(shader.uniforms, {
      mapA: { value: mapA }, mapB: { value: mapB }, mapC: { value: mapC }, uPuddles: material.userData.puddles,
      paintColor: { value: new THREE.Color(paint.color) }, paintRoughness: { value: paint.roughness },
    });
    shader.fragmentShader = worldPars + noRepeat + /* glsl */ `
      uniform sampler2D mapA; uniform sampler2D mapB; uniform sampler2D mapC; uniform float uPuddles; uniform sampler2D tMirror; uniform mat4 uMirrorMatrix; uniform vec2 uMirrorSize; uniform vec3 paintColor; uniform float paintRoughness;
      // 1 inside a painted line, with an edge as soft as one pixel, so it never flickers far away.
      float band(float x, float middle, float halfWidth) {
        float w = max(fwidth(x), 1e-4), d = abs(x - middle);
        return clamp((halfWidth - d) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * halfWidth / w + 0.15);
      }
      float value(vec2 p, float n) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        vec2 y = mod(vec2(i.y, i.y + 1.0), n);
        return mix(mix(nrHash(vec2(i.x, y.x)).x, nrHash(vec2(i.x + 1.0, y.x)).x, f.x),
                   mix(nrHash(vec2(i.x, y.y)).x, nrHash(vec2(i.x + 1.0, y.y)).x, f.x), f.y);
      }
      ` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 groundAt = (uCamWorld * vec4(-vViewPosition, 1.0)).xyz;
        vec2 m = vec2(groundAt.x, uScroll - groundAt.z); // metres: across, and along the road
        vec2 dx = dFdx(m), dy = dFdy(m), slope = vec2(0.0);
        float groundRoughness = roughness, puddle = 0.0;
        // Large soft light and dark areas.
        float broad = 0.6 * value(m / 8.0 + 40.0, ${(WRAP / 8).toFixed(1)}) + 0.4 * value(m / 2.5 + 80.0, ${(WRAP / 2.5).toFixed(1)});
        ${patterns[pattern]}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(groundRoughness, 0.05, 1.0);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec3 upright = (vec4(normal, 0.0) * viewMatrix).xyz;
        if (upright.y > 0.9) normal = normalize((viewMatrix * vec4(slope.x, 1.0, -slope.y, 0.0)).xyz);`);
    if (pattern === 'road') shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', wetRoad);
  };
  material.customProgramCacheKey = () => `ground-${pattern}`;
  return material;
}

export function createGround(scene, textures) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const front = 60, back = front - LENGTH, meshes = [];
  const slab = (material, left, right, top) => {
    const mesh = new THREE.Mesh(box, material);
    mesh.scale.set(right - left, DEEP, 1);
    mesh.position.set((left + right) / 2, top - DEEP / 2, 0);
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  const reach = (mesh, from, to) => {
    mesh.visible = from > to;
    mesh.scale.z = Math.max(from - to, 0.01);
    mesh.position.z = (from + to) / 2;
  };
  const sidewalk = groundMaterial('sidewalk', 'sidewalk', textures.paving), water = groundMaterial('ocean', 'water');
  // Every strip has two parts: before the canal and behind it.
  const banks = [
    [groundMaterial('road', 'road', textures.grain, textures.damage, textures.puddles), -7, 7, 0],
    [sidewalk, -15, -7, SIDEWALK_TOP],
    [sidewalk, 7, 11.8, SIDEWALK_TOP],
    [groundMaterial('city_ground', 'plain'), -400, -15, 0.1],
    [groundMaterial('sand', 'sand', textures.grain), 11.8, 34, -0.1],
  ].map((strip) => [slab(...strip), slab(...strip)]);
  reach(slab(water, 34, 800, WATER), front, back);
  const canal = slab(water, -400, 34, WATER);

  return {
    meshes, road: banks[0],
    update(canalZ) {
      for (const [near, far] of banks) {
        reach(near, front, Math.max(canalZ + CANAL_HALF, back));
        reach(far, Math.min(canalZ - CANAL_HALF, front), back);
      }
      reach(canal, canalZ + CANAL_HALF, canalZ - CANAL_HALF);
      canal.visible = canalZ - CANAL_HALF > back;
    },
  };
}
