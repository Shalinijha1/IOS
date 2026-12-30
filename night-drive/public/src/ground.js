// Road, sidewalks, beach and ocean. These strips stay still; only their pattern slides by.
import * as THREE from 'three';
import { SIDEWALK_TOP, WRAP } from './config.js';
import { addLampLight, noRepeat, surfaces, worldPars } from './materials.js';

const LENGTH = 1000;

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
    slope *= 1.0 - 0.45 * line;`,
  sidewalk: /* glsl */ `
    vec4 slabs = noRepeat(mapA, m, dx, dy, 8.0, 6.25, ${WRAP.toFixed(1)}, 5.0, 3.0);
    slope = (slabs.xy * 2.0 - 1.0) * 1.1;
    diffuseColor.rgb *= 2.0 * slabs.z * (0.82 + 0.36 * broad);`,
  sand: /* glsl */ `
    vec4 grain = noRepeat(mapA, m, dx, dy, 2.5, 2.0, ${WRAP.toFixed(1)}, 0.0, 6.0);
    slope = (grain.xy * 2.0 - 1.0) * 0.5;
    diffuseColor.rgb *= 0.85 + 0.3 * broad;`,
  plain: '',
};

function groundMaterial(name, pattern, mapA = null, mapB = null) {
  const s = surfaces[name], paint = surfaces.road_paint;
  const material = new THREE.MeshPhysicalMaterial({ name, color: s.color, roughness: s.roughness, metalness: s.metalness });
  material.onBeforeCompile = (shader) => {
    addLampLight(shader);
    Object.assign(shader.uniforms, {
      mapA: { value: mapA }, mapB: { value: mapB },
      paintColor: { value: new THREE.Color(paint.color) }, paintRoughness: { value: paint.roughness },
    });
    shader.fragmentShader = worldPars + noRepeat + /* glsl */ `
      uniform sampler2D mapA; uniform sampler2D mapB; uniform vec3 paintColor; uniform float paintRoughness;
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
        float groundRoughness = roughness;
        // Large soft light and dark areas.
        float broad = 0.6 * value(m / 8.0 + 40.0, ${(WRAP / 8).toFixed(1)}) + 0.4 * value(m / 2.5 + 80.0, ${(WRAP / 2.5).toFixed(1)});
        ${patterns[pattern]}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(groundRoughness, 0.05, 1.0);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec3 upright = (vec4(normal, 0.0) * viewMatrix).xyz;
        if (upright.y > 0.9) normal = normalize((viewMatrix * vec4(slope.x, 1.0, -slope.y, 0.0)).xyz);`);
  };
  material.customProgramCacheKey = () => `ground-${pattern}`;
  return material;
}

export function createGround(scene, textures) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const strip = (material, left, right, top) => {
    const mesh = new THREE.Mesh(box, material);
    mesh.scale.set(right - left, 1, LENGTH);
    mesh.position.set((left + right) / 2, top - 0.5, -LENGTH / 2 + 60);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const sidewalk = groundMaterial('sidewalk', 'sidewalk', textures.paving);
  return {
    road: strip(groundMaterial('road', 'road', textures.grain, textures.damage), -7, 7, 0),
    citySidewalk: strip(sidewalk, -15, -7, SIDEWALK_TOP),
    oceanSidewalk: strip(sidewalk, 7, 11.8, SIDEWALK_TOP),
    city: strip(groundMaterial('city_ground', 'plain'), -400, -15, 0.1),
    sand: strip(groundMaterial('sand', 'sand', textures.grain), 11.8, 34, -0.1),
    ocean: strip(groundMaterial('ocean', 'plain'), 34, 800, -0.3),
  };
}
