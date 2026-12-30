// People: body, clothes, hair and movement. One draw call per person: all pieces are joined
// into one skinned mesh, and every vertex knows which colour of the person it uses.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const PART = { skin: 0, hair: 1, top: 2, bottom: 3, shoes: 4, eyes: 5, lashes: 6, cap: 7 };
const partOf = (n) => n.startsWith('skin') ? 0 : n.startsWith('hair') ? 1 : /shirt|jacket/.test(n) ? 2 : /pants|shorts|skirt/.test(n) ? 3 : n === 'shoes' ? 4 : n === 'eyes' ? 5 : n === 'lashes' ? 6 : 7;
export const SKINS = [0xd9a284, 0xc98f6b, 0xae7450, 0x844f33, 0x5c3522, 0x3f2417];
export const HAIRS = [0x15100d, 0x2c1b12, 0x553420, 0x8a5a2c, 0xc79a56, 0x7d7d7d, 0x8c2f1f];
const EYES = [0x3b2414, 0x5a3a1e, 0x41603c, 0x3d6584];

const lib = { bodies: {}, moves: {}, info: null };
export async function loadPeople(base = './assets/people/') {
  const loader = new GLTFLoader();
  lib.info = await (await fetch(base + 'people.json')).json();
  const names = ['m1', 'm2', 'm3', 'f1', 'f2', 'f3'];
  const [moves, ...bodies] = await Promise.all([loader.loadAsync(base + 'moves.glb'), ...names.map((n) => loader.loadAsync(`${base}person_${n}.glb`))]);
  for (const c of moves.animations) lib.moves[c.name] = c;
  names.forEach((n, i) => {
    const parts = {}; let bones = null;
    bodies[i].scene.traverse((o) => { if (o.isSkinnedMesh) { parts[o.name] = o.geometry; bones = o.skeleton; } });
    lib.bodies[n] = { parts, bones, info: lib.info[n] };
  });
  return lib;
}
export const people = lib;

const cache = new Map();
// outfit: { top, bottom, hair, cap }
function geometryFor(body, outfit, lod) {
  const key = [body, outfit.top, outfit.bottom, outfit.hair, outfit.cap ? 1 : 0, lod].join();
  if (cache.has(key)) return cache.get(key);
  const b = lib.bodies[body];
  const want = ['skin_head', 'skin_hands', 'eyes', 'lashes', 'shoes', outfit.top, outfit.bottom];
  if (outfit.hair && outfit.hair !== 'none') want.push(outfit.hair);
  if (outfit.cap) want.push('cap');
  if (outfit.top === 'shirt_tee') want.push('skin_arms');
  if (outfit.bottom !== 'pants') want.push('skin_legs');
  const list = want.map((n) => [n, b.parts[`${n}_L${lod}`]]).filter((x) => x[1]);
  const total = list.reduce((s, [, g]) => s + g.attributes.position.count, 0), tris = list.reduce((s, [, g]) => s + g.index.count, 0);
  const out = new THREE.BufferGeometry(), index = new Uint16Array(tris), part = new Float32Array(total), rest = new Float32Array(total * 3);
  const join = {};
  let v = 0, t = 0;
  const eye = b.info.eye;
  for (const [n, g] of list) {
    for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'color']) {
      const a = g.attributes[name]; join[name] ??= new THREE.BufferAttribute(new a.array.constructor(total * a.itemSize), a.itemSize, a.normalized); join[name].array.set(a.array, v * a.itemSize);
    }
    part.fill(partOf(n), v, v + g.attributes.position.count);
    rest.set(g.attributes.position.array, v * 3);
    if (n === 'eyes') { // for the iris: the direction from the middle of the eye
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const s = Math.sign(p.getX(i)); rest.set([(p.getX(i) - s * eye[0]) / b.info.eyeR, (p.getY(i) - eye[1]) / b.info.eyeR, (p.getZ(i) - eye[2]) / b.info.eyeR], (v + i) * 3); }
    }
    for (let i = 0; i < g.index.count; i++) index[t + i] = g.index.getX(i) + v;
    v += g.attributes.position.count; t += g.index.count;
  }
  for (const k in join) out.setAttribute(k, join[k]);
  out.setAttribute('aPart', new THREE.BufferAttribute(part, 1)); out.setAttribute('aRest', new THREE.BufferAttribute(rest, 3)); out.setIndex(new THREE.BufferAttribute(index, 1));
  out.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5); out.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -0.4, -1), new THREE.Vector3(1, 2.2, 1));
  cache.set(key, out);
  return out;
}

export const personShared = { uWet: { value: 0 } };
function personMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  const u = { uPal: { value: Array.from({ length: 8 }, () => new THREE.Color()) }, uStyle: { value: new THREE.Vector4(0, 0, 1, 0) }, uMark: { value: new THREE.Color(1, 1, 1) }, uFace: { value: new THREE.Vector4(1.6, 0.05, 0.03, 0) } };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, personShared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart; attribute vec3 aRest; attribute vec4 color; varying float vPart; varying vec3 vRest; varying vec4 vMark;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = aPart; vRest = aRest; vMark = color;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
      uniform vec3 uPal[8]; uniform vec4 uStyle, uFace; uniform vec3 uMark; uniform float uWet; varying float vPart; varying vec3 vRest; varying vec4 vMark;
      float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float pRough; float pBump;`)
      .replace('#include <map_fragment>', /* glsl */ `
      int part = int(vPart + 0.5); float edge = (vMark.b * 255.0 - 128.0) / 1270.0; if (part == 1) edge += 0.012 * (n3(vRest * vec3(300.0, 60.0, 300.0)) - 0.6); if (edge < 0.0) discard; vec3 col = uPal[part]; pRough = 0.8; pBump = 0.0; vec3 R = vRest;
      if (part == 0) { // skin
        float n = n3(R * 160.0), big = n3(R * 28.0);
        col *= 0.90 + 0.12 * big + 0.06 * n;
        col = mix(col, col * vec3(1.12, 0.80, 0.76), 0.35 * smoothstep(0.45, 0.8, n3(R * 14.0)));
        vec3 f = R - vec3(0.0, uFace.x, uFace.z);
        if (f.z > -0.03 && uFace.x > 1.0) {
          col = mix(col, col * vec3(1.06, 0.62, 0.60), smoothstep(0.15, 0.75, vMark.r) * 0.75);
          vec2 e = vec2(abs(f.x) - uFace.y, f.y);
          float arch = 0.021 - 5.0 * e.x * e.x + e.x * 0.05;
          float brow = smoothstep(0.0055, 0.0015, abs(e.y - arch)) * smoothstep(0.026, 0.019, abs(e.x + 0.001));
          col = mix(col, uPal[1] * 0.8, brow * (0.55 + 0.45 * n3(R * vec3(900.0, 200.0, 200.0))));
          float beard = uStyle.w * smoothstep(-0.035, -0.055, f.y) * smoothstep(-0.02, 0.02, f.z) * (1.0 - smoothstep(0.2, 0.6, vMark.r));
          col = mix(col, uPal[1], beard * (0.35 + 0.4 * n));
        }
        pRough = 0.52 + 0.16 * n; pBump = n * 0.0004;
      } else if (part == 5) { // eyes
        vec2 c = R.xy + vec2(0.0, 0.02); float r = length(c);
        col = vec3(0.86, 0.83, 0.80);
        if (R.z > 0.0) { float a = atan(c.y, c.x); col = mix(col, uPal[5] * (0.7 + 0.6 * n3(vec3(a * 9.0, r * 6.0, 1.0))), smoothstep(0.53, 0.48, r)); col *= 1.0 - 0.7 * smoothstep(0.06, 0.0, abs(r - 0.5)); col = mix(col, vec3(0.004), smoothstep(0.24, 0.20, r)); }
        pRough = 0.08;
      } else if (part == 1 || part == 6) {
        float s = n3(vec3(R.x * 420.0, R.y * 40.0, R.z * 420.0)), l = n3(vec3(R.x * 90.0, R.y * 12.0, R.z * 90.0));
        col *= 0.55 + 0.6 * s * (0.5 + l); pRough = 0.42 + 0.2 * s; pBump = s * 0.0022 + l * 0.003;
      } else {
        float weave = n3(R * vec3(700.0, 700.0, 700.0)), fold = n3(R * vec3(16.0, 9.0, 16.0)) * 0.6 + n3(R * vec3(34.0, 15.0, 34.0) + 7.0) * 0.4;
        col *= 0.80 + 0.12 * weave + 0.18 * fold; pRough = 0.86; pBump = fold * 0.012 + weave * 0.0004;
        if (part == 2) {
          float style = uStyle.x;
          if (style > 0.5 && style < 1.5) col = mix(col, uMark, smoothstep(0.45, 0.5, abs(fract(R.y * 14.0) - 0.5) * 2.0 - 0.15)); // stripes
          else if (style > 1.5 && style < 2.5) { float q = n3(R * 26.0) + 0.35 * n3(R * 60.0); col = mix(col, uMark, smoothstep(0.80, 0.84, q)); col = mix(col, uMark * vec3(0.3, 0.8, 0.5), smoothstep(0.36, 0.32, q) * 0.8); } // big flowers
          else if (style > 2.5 && style < 3.5) { if (R.z > 0.0 && abs(R.x) < 0.10 && abs(R.y - 1.30) < 0.018) col = uMark; if (abs(R.x) < 0.006 && R.z > 0.0) col *= 0.45; } // jacket with a chest stripe and a zip
          else if (style > 3.5) { if (abs(R.x) < 0.004 && R.z > 0.0) col *= 0.6; if (R.z < 0.0 && abs(R.x) < 0.13 && abs(R.y - 1.33) < 0.03) col = uMark; if (R.z > 0.0 && abs(R.x - 0.085) < 0.022 && abs(R.y - 1.33) < 0.028) col = vec3(0.75, 0.6, 0.25); } // uniform
        }
        if (part == 3) { float seam = min(abs(abs(R.x) - 0.17), 1.0); col *= 0.75 + 0.25 * smoothstep(0.0, 0.004, seam); col *= 0.9 + 0.25 * smoothstep(0.5, 0.9, n3(R * vec3(6.0, 5.0, 6.0))); if (uStyle.y > 0.5) pRough = 0.92; }
        if (edge < 0.022 && part < 4) { float s = smoothstep(0.0012, 0.0, abs(edge - 0.018)); col *= 1.0 - 0.35 * s; pBump += 0.0012 * smoothstep(0.018, 0.017, edge); } // the hem
        if (part == 4) { pRough = 0.5; if (R.y < 0.022) col = uMark * 0.8; pBump *= 0.3; }
      }
      col *= mix(1.0, 0.72, uWet); pRough = mix(pRough, pRough * 0.55, uWet);
      diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pRough;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
      { vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition); float hx = dFdx(pBump), hy = dFdy(pBump);
        vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1);
        float k = smoothstep(14.0, 3.0, length(vViewPosition)); normal = normalize(abs(det) * normal + k * sign(det) * (hx * r1 + hy * r2)); }`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
      if (vPart < 0.5) { // light that goes a little way into the skin
        float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        reflectedLight.indirectDiffuse *= vec3(1.10, 0.98, 0.94); reflectedLight.directDiffuse += reflectedLight.directDiffuse * vec3(0.12, 0.02, 0.0) + rim * reflectedLight.indirectDiffuse * vec3(0.35, 0.12, 0.08); }`);
  };
  m.customProgramCacheKey = () => 'person';
  return m;
}

const pick = (r, a) => a[Math.floor(r() * a.length)];
export function randomLook(r) {
  const body = pick(r, ['m1', 'm1', 'm2', 'm3', 'f1', 'f1', 'f2', 'f3']), woman = body[0] === 'f';
  const tones = { m1: [0, 1, 2], m2: [3, 4, 5], m3: [0, 1, 2], f1: [0, 1, 2], f2: [3, 4, 5], f3: [1, 2, 3] }[body];
  const cloth = () => new THREE.Color().setHSL(r(), 0.1 + r() * 0.55, 0.12 + r() * 0.6).getHex();
  return {
    body, skin: SKINS[pick(r, tones)], hairColor: r() < 0.12 ? HAIRS[5] : HAIRS[Math.floor(r() * (body[1] === '2' ? 2 : 5))], eyes: pick(r, EYES),
    top: pick(r, ['shirt_tee', 'shirt_tee', 'shirt_long', 'jacket']), bottom: woman && r() < 0.35 ? 'skirt' : r() < 0.3 ? 'shorts' : 'pants', hair: woman ? pick(r, ['hair_long', 'hair_long', 'hair_full']) : pick(r, ['hair_short', 'hair_short', 'hair_full', 'none']),
    cap: !woman && r() < 0.16, topColor: cloth(), bottomColor: pick(r, [0x1c2433, 0x22252b, 0x3b4a63, 0x8a7a5e, 0x2b2b2b, 0x6d7078, 0xb5a98e]), shoes: pick(r, [0x1a1a1a, 0xdedad2, 0x54351f, 0x7e2020, 0x2e4a7a]), capColor: cloth(), mark: pick(r, [0xf2efe6, 0xe8c04a, 0xd65f45, 0x1f1f24]),
    style: pick(r, [0, 0, 0, 1, 2]), beard: woman ? 0 : pick(r, [0, 0, 0.5, 1]), size: 0.96 + r() * 0.08,
  };
}
export const POLICE_LOOK = { body: 'm1', skin: SKINS[1], hairColor: HAIRS[0], eyes: EYES[0], top: 'shirt_long', bottom: 'pants', hair: 'hair_short', cap: true, topColor: 0x172238, bottomColor: 0x141a28, shoes: 0x0b0b0d, capColor: 0x101828, mark: 0xe9edf5, style: 4, beard: 0, size: 1.02 };

export class Person {
  constructor(look, lod = 0) {
    this.group = new THREE.Group();
    this.material = personMaterial();
    this.lod = -1; this.actions = {}; this.now = null; this.weight = 0;
    this.setLook(look, lod);
  }
  setLook(look, lod = this.lod) {
    const fresh = !this.look || this.look.body !== look.body;
    this.look = { ...look };
    const b = lib.bodies[look.body];
    if (fresh) {
      this.mesh?.removeFromParent();
      const map = new Map(), src = b.bones.bones;
      for (const o of src) { const n = new THREE.Bone(); n.name = o.name; n.position.copy(o.position); map.set(o, n); }
      for (const o of src) if (map.has(o.parent)) map.get(o.parent).add(map.get(o));
      this.bones = Object.fromEntries([...map.values()].map((n) => [n.name, n]));
      this.skeleton = new THREE.Skeleton(src.map((o) => map.get(o)), b.bones.boneInverses.map((m) => m.clone()));
      this.mesh = new THREE.SkinnedMesh(geometryFor(look.body, look, lod), this.material);
      this.mesh.add(map.get(src[0])); this.mesh.bind(this.skeleton, new THREE.Matrix4());
      this.mesh.castShadow = this.mesh.receiveShadow = true;
      this.group.add(this.mesh);
      this.mixer = new THREE.AnimationMixer(this.mesh); this.actions = {}; const was = this.now; this.now = null;
      this.hipScale = b.info.joints.Hips[1] / lib.bodies.m1.info.joints.Hips[1];
      if (was) this.play(was, 0);
    }
    this.lod = lod; this.mesh.geometry = geometryFor(look.body, look, lod);
    const u = this.material.userData.u, p = u.uPal.value;
    p[0].set(look.skin); p[1].set(look.hairColor); p[2].set(look.topColor); p[3].set(look.bottomColor); p[4].set(look.shoes); p[5].set(look.eyes); p[6].set(0x0b0705); p[7].set(look.capColor);
    u.uMark.value.set(look.mark); u.uStyle.value.set(look.style, 0, 1, look.beard);
    u.uFace.value.set(b.info.eye[1], b.info.eye[0], b.info.eye[2] - 0.02, 0);
    this.group.scale.setScalar(look.size ?? 1);
  }
  setLod(l) { if (l !== this.lod) { this.lod = l; this.mesh.geometry = geometryFor(this.look.body, this.look, l); } }
  play(name, fade = 0.22, speed = 1) {
    if (this.now === name) { this.actions[name].timeScale = speed; return this.actions[name]; }
    const clip = lib.moves[name]; if (!clip) throw new Error('no such move: ' + name);
    const a = (this.actions[name] ??= this.mixer.clipAction(clip)), old = this.actions[this.now];
    a.reset().setEffectiveWeight(1).play(); a.timeScale = speed;
    if (name === 'jump') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    if (old && fade > 0) old.crossFadeTo(a, fade, false); else old?.stop();
    this.now = name;
    return a;
  }
  update(dt) {
    this.mixer.update(dt);
    if (this.hipScale !== 1) this.bones.Hips.position.multiplyScalar(this.hipScale);
  }
  free() { this.mixer.stopAllAction(); this.group.removeFromParent(); this.material.dispose(); this.skeleton.dispose(); }
}
