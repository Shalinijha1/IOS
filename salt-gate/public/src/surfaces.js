// Shared surface shaders. Every material of the city goes through lit(): it adds the light of
// street lamps, signs and shop windows (two small maps of the city seen from above), the open
// sky a place can see, rain wetness, and lightning-fast "bounce" light. Real lights are only used
// for the sun, headlights and the searchlight.
import * as THREE from 'three';

export const AREA = { x: -340, z: -440, w: 1580, h: 720 }; // the part of the world that the light maps cover
export const shared = {
  tNight: { value: null }, tPlace: { value: null }, uArea: { value: new THREE.Vector4(AREA.x, AREA.z, 1 / AREA.w, 1 / AREA.h) },
  uNight: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1, 0, 0.35) }, uBounce: { value: new THREE.Color(0, 0, 0) }, uInside: { value: new THREE.Color(1.9, 1.65, 1.3) },
  tMirror: { value: null }, uMirrorMatrix: { value: new THREE.Matrix4() }, uMirrorSize: { value: new THREE.Vector2(1, 1) }, uMirror: { value: 0 }, uDayRoom: { value: 0.4 }, uRain: { value: 0 },
};
export const NOISE = /* glsl */ `
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return n2(p) * 0.5 + n2(p * 2.03 + 7.1) * 0.25 + n2(p * 4.1 + 3.7) * 0.125 + n2(p * 8.3) * 0.0625; }`;

export function lit(material, { head = '', vertex = '', color = '', rough = '', normal = '', glow = '', end = '', vhead = '', key = '', uniforms = {}, inside = true, wet = true } = {}) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (s, r) => {
    before?.call(material, s, r);
    Object.assign(s.uniforms, shared, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWorld; uniform float uTime, uNight; uniform vec3 uWind;\n${vhead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWorld = (modelMatrix * wp).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vWorld; uniform sampler2D tNight, tPlace; uniform vec4 uArea; uniform float uTime, uNight, uWet, uRain, uDayRoom; uniform vec3 uBounce, uInside; float wetHere = 0.0;
        ${NOISE}\n${head}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}\n${wet ? 'roughnessFactor *= 1.0 - 0.45 * uWet; diffuseColor.rgb *= 1.0 - 0.30 * uWet;' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glow}`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        { vec3 nW = inverseTransformDirection(normal, viewMatrix), pW = vWorld + nW * 1.1; vec2 q = (pW.xz - uArea.xy) * uArea.zw;
          vec4 night = texture2D(tNight, q), here = texture2D(tPlace, q);
          float high = exp(-max(pW.y - 1.5, 0.0) * 0.17), side = 0.42 + 0.58 * max(nW.y, 0.0) + 0.1 * min(nW.y, 0.0);
          float room = here.r * step(vWorld.y, 6.2) * ${inside ? '1.0' : '0.0'};
          vec3 lamp = night.rgb * uNight * high * side * (1.0 - room) + uInside * room * (0.55 + 0.45 * abs(nW.y));
          reflectedLight.directDiffuse += lamp * diffuseColor.rgb * (1.0 - metalnessFactor) * 0.32;
          float open = mix(here.g, 1.0, smoothstep(4.0, 34.0, pW.y)) * (1.0 - 0.94 * room);
          reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= mix(open, 1.0, 0.35 * (1.0 - room));
          reflectedLight.indirectDiffuse += uBounce * diffuseColor.rgb * (1.0 - open * 0.6) * high * (1.0 - room) * (0.75 - 0.25 * nW.y); }\n${end}`);
  };
  material.customProgramCacheKey = () => `lit${key}${inside}${wet}${before ? 'b' : ''}`;
  return material;
}

let loader; const cache = new Map(), waiting = [];
export function texture(file, srgb, anisotropy = 8) {
  if (cache.has(file)) return cache.get(file);
  loader ??= new THREE.TextureLoader();
  const t = loader.load(`./assets/tex/${file}.jpg`, undefined, undefined, () => console.warn('missing texture', file)); // fine to arrive later
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(file, t); return t;
}
// size = metres that one picture covers
export function pbr(name, size, o = {}, extra = {}) {
  const maps = { map: texture(name + '_diff', true), normalMap: texture(name + '_nor'), roughnessMap: texture(name + '_arm') };
  const m = new THREE.MeshStandardMaterial({ ...maps, vertexColors: true, roughness: 1, metalness: 0, ...o });
  for (const t of Object.values(maps)) t.repeat.set(1 / size, 1 / size);
  // Two sizes of the same picture mixed: no visible repeat.
  return lit(m, { key: 'pbr' + (extra.key ?? ''), ...extra, color: /* glsl */ `{ vec3 far = texture2D(map, vMapUv * 0.23 + 0.37).rgb; float lum = dot(far, vec3(0.33)) / max(dot(textureLod(map, vMapUv, 9.0).rgb, vec3(0.33)), 0.05); diffuseColor.rgb *= mix(1.0, lum, 0.45); }\n${extra.color ?? ''}` });
}
