// Car bodies made in code: a smooth shell from cross-sections, with a greenhouse on top.
// Shut lines, windows, lights and grilles are drawn exactly in the shader, from the place on the
// car, so they stay sharp close up. Forward is +z, up is +y, metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// a soft curve through points [[x, y], …], x going up
function curve(pts) {
  const n = pts.length, m = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return pts[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + pts[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}

// L length, W width, H height, belt = height of the shoulder; top/side = [part of the length from the back 0..1, height]
export const CARS = {
  sedan: { L: 4.76, W: 1.86, H: 1.44, belt: 0.93, base: 0.20, r: 0.335, wb: 2.84, fo: 0.88, top: [[0, 0.86], [0.03, 0.99], [0.16, 1.02], [0.6, 0.99], [0.72, 0.98], [0.93, 0.80], [1, 0.64]], side: [[0, 0.80], [0.08, 0.92], [0.45, 0.93], [0.72, 0.90], [0.94, 0.74], [1, 0.60]], glass: { a: 0.735, c: 0.545, d: 0.30, b: 0.115 }, roofIn: 0.17, doors: [0.665, 0.455, 0.245], mass: 1450, power: 1, seats: 4 },
  compact: { L: 4.12, W: 1.80, H: 1.49, belt: 0.95, base: 0.20, r: 0.325, wb: 2.60, fo: 0.80, top: [[0, 0.80], [0.04, 0.98], [0.2, 1.02], [0.6, 1.00], [0.76, 0.99], [0.94, 0.83], [1, 0.66]], side: [[0, 0.80], [0.08, 0.96], [0.45, 0.95], [0.76, 0.92], [0.94, 0.77], [1, 0.62]], glass: { a: 0.79, c: 0.585, d: 0.10, b: 0.012 }, roofIn: 0.16, doors: [0.715, 0.46, 0.235], mass: 1180, power: 0.85, seats: 4 },
  suv: { L: 4.72, W: 1.96, H: 1.74, belt: 1.09, base: 0.25, r: 0.385, wb: 2.86, fo: 0.88, top: [[0, 0.92], [0.03, 1.12], [0.2, 1.16], [0.6, 1.16], [0.74, 1.15], [0.95, 1.02], [1, 0.82]], side: [[0, 0.92], [0.06, 1.09], [0.45, 1.09], [0.74, 1.06], [0.95, 0.94], [1, 0.76]], glass: { a: 0.765, c: 0.60, d: 0.085, b: 0.012 }, roofIn: 0.17, doors: [0.695, 0.47, 0.265], mass: 1980, power: 1.05, seats: 5 },
  coupe: { L: 4.50, W: 1.90, H: 1.30, belt: 0.86, base: 0.16, r: 0.345, wb: 2.66, fo: 0.90, top: [[0, 0.78], [0.03, 0.94], [0.15, 0.97], [0.6, 0.92], [0.70, 0.90], [0.93, 0.71], [1, 0.55]], side: [[0, 0.72], [0.08, 0.87], [0.25, 0.90], [0.45, 0.85], [0.72, 0.83], [0.94, 0.66], [1, 0.52]], glass: { a: 0.70, c: 0.495, d: 0.36, b: 0.07 }, roofIn: 0.20, doors: [0.65, 0.33, 0.33], mass: 1390, power: 1.45, seats: 2 },
  van: { L: 5.30, W: 2.02, H: 2.24, belt: 1.18, base: 0.24, r: 0.36, wb: 3.20, fo: 0.92, top: [[0, 0.95], [0.02, 1.22], [0.2, 1.24], [0.7, 1.24], [0.82, 1.20], [0.96, 1.02], [1, 0.80]], side: [[0, 0.95], [0.04, 1.17], [0.45, 1.18], [0.82, 1.13], [0.96, 0.95], [1, 0.74]], glass: { a: 0.875, c: 0.715, d: 0.015, b: 0.006 }, roofIn: 0.10, doors: [0.805, 0.575, 0.30], mass: 2150, power: 0.9, seats: 3, cargo: true },
};
CARS.police = { ...CARS.sedan, mass: 1650, power: 1.35, police: true };
CARS.ambulance = { ...CARS.van, mass: 2500, power: 1.15, medic: true };
CARS.taxi = { ...CARS.sedan, taxi: true };

const slot = (g, s) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.setAttribute('aSlot', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(s), 1)); return g; };
function soft(w, h, d, r = 0.02, seg = 2) { // a box with rounded edges
  const g = new THREE.BoxGeometry(w, h, d, seg + 2, seg + 2, seg + 2), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(); r = Math.min(r, w / 2, h / 2, d / 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(Math.min(w / 2 - r, Math.max(r - w / 2, v.x)), Math.min(h / 2 - r, Math.max(r - h / 2, v.y)), Math.min(d / 2 - r, Math.max(r - d / 2, v.z)));
    v.sub(c); if (v.lengthSq() > 1e-12) { v.normalize(); n.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); }
  }
  return g;
}
export const softBox = soft;

function grid(rows, cols, at, s, flip) {
  const p = new Float32Array(rows * cols * 3), idx = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) p.set(at(i, j), (i * cols + j) * 3);
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
  return slot(g, s);
}

export function buildCar(type, lod = 0) {
  const c = CARS[type], hw = c.W / 2, hl = c.L / 2, zOf = (t) => (t - 0.5) * c.L;
  const top = curve(c.top), side = curve(c.side), parts = [];
  const hubF = hl - c.fo, hubR = hubF - c.wb;
  // --- lower body: rings from back to front ---
  const N = lod ? 26 : 72, M = lod ? 11 : 27, R = 0.17;
  const ring = (z, shrink, j) => {
    const t = z / c.L + 0.5, e = Math.abs(z) / hl, w = hw * (1 - 0.13 * e ** 5 - (z > 0 ? 0.03 : 0.01) * e * e), yt = top(t), ys = Math.min(side(t), yt - 0.02);
    const lift = 0.07 * e ** 8, yb = c.base + lift;
    const flare = 0.022 * (Math.exp(-(((z - hubF) / 0.46) ** 2)) + Math.exp(-(((z - hubR) / 0.46) ** 2)));
    const P = [[0, yb], [w * 0.55, yb], [w * 0.90, yb + 0.012], [w * 0.972, yb + 0.07], [w * 0.985 + flare * 0.6, yb + (ys - yb) * 0.32], [w * 1.0 + flare, yb + (ys - yb) * 0.62], [w * 0.992 + flare * 0.7, yb + (ys - yb) * 0.80], [w * 0.955, ys - 0.012], [w * 0.905, ys + (yt - ys) * 0.42], [w * 0.60, yt - (yt - ys) * 0.10], [0, yt]];
    const u = (j / (M - 1)) * (P.length - 1), k = Math.min(P.length - 2, Math.floor(u)), f = u - k, q = (i) => P[Math.max(0, Math.min(P.length - 1, i))];
    const cr = (a, b, d, e2, f2) => 0.5 * (2 * b + (d - a) * f2 + (2 * a - 5 * b + 4 * d - e2) * f2 * f2 + (3 * b - a - 3 * d + e2) * f2 ** 3);
    let x = cr(q(k - 1)[0] * (k === 0 ? -1 : 1), q(k)[0], q(k + 1)[0], q(k + 2)[0] * (k + 2 > P.length - 1 ? -1 : 1), f), y = cr(q(k - 1)[1], q(k)[1], q(k + 1)[1], q(k + 2)[1], f);
    const my = (yb + yt) / 2; x *= 1 - shrink * 0.5; y = my + (y - my) * (1 - shrink);
    return [x, y];
  };
  const shell = (i, j) => {
    const left = j < M, jj = left ? j : 2 * M - 2 - j; // all the way round
    let u = i / (N - 1), z, shrink = 0;
    const cap = lod ? 0.12 : 0.10;
    if (u < cap) { const a = (u / cap); z = -hl + R * (1 - Math.sin(Math.min(1, a * 1.0) * Math.PI / 2)) * 0.9; shrink = a < 1 ? (1 - a) ** 1.6 * 0.9 : 0; z = -hl + R * 0.55 * a * a; }
    else if (u > 1 - cap) { const a = (1 - u) / cap; shrink = (1 - a) ** 1.6 * 0.9; z = hl - R * 0.55 * a * a; }
    else z = -hl + R * 0.55 + (c.L - R * 1.1) * ((u - cap) / (1 - 2 * cap));
    const [x, y] = ring(z, shrink, jj), nx = x / hw, bend = z > 0 ? 0.30 : 0.13;
    const near = sm(hl - 0.75, hl, Math.abs(z)); // the nose and the tail are curved, seen from above
    const lean = z > 0 ? -0.10 * sm(0.5, 0.9, y) : 0.05 * sm(0.7, 1.0, y);
    return [left ? x : -x, y, z - Math.sign(z) * near * bend * nx * nx + near * lean];
  };
  parts.push(grid(N, 2 * M - 1, shell, 20, false));
  // --- greenhouse ---
  const G = c.glass, za = zOf(G.a), zc = zOf(G.c), zd = zOf(G.d), zb = zOf(G.b), Q = lod ? 24 : 64, H = c.H, b = c.belt - 0.03, wIn = hw * 0.93, wRoof = hw * (0.93 - c.roofIn);
  const hs = lod ? [0, 0.5, 0.92, 1.02, 1.1] : [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.87, 0.94, 0.985, 1.01, 1.03, 1.06, 1.10, 1.2];
  const rings = [];
  const roof = (i, j) => {
    const h = hs[i], hh = Math.min(h, 0.985), a = (j / Q) * Math.PI * 2, ex = 2 / 7, cs = Math.cos(a), sn = Math.sin(a);
    const w = wIn + (wRoof - wIn) * hh ** 1.25, zf = za + (zc - za) * hh ** 1.05, zr = zb + (zd - zb) * hh ** 1.1;
    let x = w * Math.sign(cs) * Math.abs(cs) ** ex, z = (zf + zr) / 2 + (zf - zr) / 2 * Math.sign(sn) * Math.abs(sn) ** ex, y = b + (H - 0.05 - b) * hh;
    z -= (sn > 0 ? 1 : -1) * 0.10 * (x / w) ** 2 * Math.abs(sn) ** 2; // curved glass
    if (h > 0.985) { const k = Math.min(1, (h - 0.985) / 0.215), s = 1 - k ** 1.6; const mz = (zf + zr) / 2; x *= s; z = mz + (z - mz) * s; y = H - 0.05 + 0.05 * Math.sin(Math.min(1, k * 2.2) * Math.PI / 2) ; }
    return [x, y, z];
  };
  parts.push(grid(hs.length, Q + 1, roof, 21, false));
  // --- wheel wells: dark, inside the arches ---
  for (const z of [hubF, hubR]) for (const s of [1, -1]) {
    const w = new THREE.CylinderGeometry(c.r + 0.075, c.r + 0.075, 0.34, lod ? 10 : 20, 1, true).rotateZ(Math.PI / 2).translate(s * (hw - 0.21), c.r, z); w.scale(1, 1, 1);
    const idx = w.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } const n = w.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    parts.push(slot(w, 2));
    parts.push(slot(new THREE.CircleGeometry(c.r + 0.075, lod ? 10 : 20).rotateY(s * Math.PI / 2).translate(s * (hw - 0.37), c.r, z), 2));
  }
  if (!lod) {
    const mz = zOf(c.doors[0]) - 0.10, my = c.belt + 0.09;
    for (const s of [1, -1]) {
      parts.push(slot(soft(0.21, 0.135, 0.11, 0.05).translate(s * (hw + 0.045), my, mz), 0), slot(new THREE.PlaneGeometry(0.17, 0.10).rotateY(Math.PI).translate(s * (hw + 0.045), my, mz - 0.057), 13), slot(soft(0.10, 0.03, 0.05, 0.012).translate(s * (hw - 0.03), my - 0.05, mz), 2));
      for (const d of [c.doors[1], c.doors[2]]) if (d !== c.doors[1] || c.doors[1] !== c.doors[2] || true) parts.push(slot(soft(0.035, 0.028, 0.19, 0.012).translate(s * (hw * 0.985), c.belt - 0.10, zOf(d) + 0.19), type === 'van' ? 2 : 0));
      parts.push(slot(new THREE.CylinderGeometry(0.032, 0.032, 0.12, 12, 1, true).rotateX(Math.PI / 2).translate(s * hw * 0.62, c.base + 0.08, -hl + 0.06), 3));
    }
    // The inside, seen when you sit in the car.
    const seatZ = zOf((G.c + G.d) / 2) + 0.15;
    parts.push(slot(soft(hw * 1.7, 0.24, 0.42, 0.08).translate(0, c.belt - 0.10, za - 0.55), 4), slot(soft(0.24, 0.16, 0.03, 0.01).rotateX(-0.3).translate(0, c.belt + 0.03, za - 0.78), 9));
    const wheel = new THREE.TorusGeometry(0.18, 0.016, 8, 26).rotateX(-0.42).translate(hw * 0.42, c.belt + 0.0, za - 0.86); parts.push(slot(wheel, 4), slot(soft(0.30, 0.04, 0.02, 0.008).rotateX(-0.42).translate(hw * 0.42, c.belt, za - 0.86), 4));
    for (const s of [1, -1]) parts.push(slot(soft(0.5, 0.62, 0.14, 0.06).rotateX(-0.2).translate(s * hw * 0.42, c.belt - 0.15, seatZ - 0.35), 5));
    if (type === 'suv') for (const s of [1, -1]) parts.push(slot(soft(0.035, 0.035, (zc - zd) * 0.95, 0.015).translate(s * (wRoof - 0.06), H + 0.02, (zc + zd) / 2), 3));
  }
  if (c.police) { const z = (zc + zd) / 2 + 0.1; for (const s of [1, -1]) parts.push(slot(soft(0.52, 0.10, 0.24, 0.035).translate(s * 0.29, H + 0.055, z), s > 0 ? 16 : 17)); parts.push(slot(soft(1.12, 0.03, 0.26, 0.01).translate(0, H + 0.005, z), 2)); if (!lod) parts.push(slot(soft(0.9, 0.36, 0.06, 0.02).translate(0, 0.55, hl + 0.05), 2)); }
  if (c.medic) { const z = zd * 0.2 + zc * 0.8; for (const s of [1, -1]) parts.push(slot(soft(0.66, 0.12, 0.26, 0.04).translate(s * 0.38, H + 0.06, z), s > 0 ? 16 : 17), slot(soft(0.016, 0.20, c.L * 0.80, 0.006).translate(s * (hw + 0.012), c.belt - 0.24, -0.25), 12), slot(soft(0.02, 0.46, 0.16, 0.008).translate(s * (hw * 0.955), c.belt + 0.50, -1.0).rotateZ(0), 12), slot(soft(0.02, 0.16, 0.46, 0.008).translate(s * (hw * 0.955), c.belt + 0.50, -1.0), 12), slot(soft(0.12, 0.10, 0.10, 0.03).translate(s * 0.75, H + 0.02, zd + 0.15), s > 0 ? 17 : 16)); }
  if (c.taxi) parts.push(slot(soft(0.46, 0.15, 0.18, 0.04).translate(0, H + 0.07, (zc + zd) / 2 + 0.15), 18));
  const g = mergeGeometries(parts); g.setAttribute('aRest', g.attributes.position.clone());
  g.computeBoundingSphere(); g.computeBoundingBox();
  const f4 = (...a) => new THREE.Vector4(...a);
  return { geometry: g, spec: { ...c, type, hw, hl, hubF, hubR, track: hw - 0.125,
    uniforms: { dim: f4(hl, hw, c.belt, H), arch: f4(hubF, hubR, c.r + 0.062, c.r), doors: f4(zOf(c.doors[0]), zOf(c.doors[1]), zOf(c.doors[2]), c.base), glass: f4(za, zc, zd, zb), kind: f4(c.police ? 1 : c.taxi ? 2 : c.cargo ? 3 : 0, wIn, wRoof, 1) } } };
}

export function buildWheel(r = 0.335, width = 0.225, style = 0, lod = 0) {
  const parts = [], w = width / 2, rim = r * 0.70, seg = lod ? 14 : 36;
  const lathe = (pts, s) => parts.push(slot(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg).rotateZ(-Math.PI / 2), s));
  lathe([[rim, -w * 0.86], [rim + 0.02, -w], [r - 0.03, -w * 1.02], [r - 0.006, -w * 0.86], [r, -w * 0.6], [r, w * 0.6], [r - 0.006, w * 0.86], [r - 0.03, w * 1.02], [rim + 0.02, w], [rim, w * 0.86]], 10);
  lathe([[rim * 0.97, -w * 0.9], [rim * 0.93, -w * 0.5], [rim * 0.90, w * 0.55], [rim * 0.955, w * 0.8], [rim * 1.02, w * 0.9]], 11);
  lathe([[0, w * 0.05], [rim * 0.66, w * 0.05], [rim * 0.68, 0]], 3); lathe([[0, -w * 0.2], [rim * 0.95, -w * 0.2]], 2);
  const n = [5, 10, 7][style];
  for (let i = 0; i < n; i++) { const g = soft(0.028, rim * 0.80, style === 1 ? 0.028 : 0.062, 0.01, 1), a = (i / n) * Math.PI * 2; g.translate(w * 0.62, rim * 0.53, 0).rotateX(a); parts.push(slot(g, 11)); }
  lathe([[0, w * 0.72], [rim * 0.20, w * 0.70], [rim * 0.24, w * 0.5]], 11);
  const g = mergeGeometries(parts); g.setAttribute('aRest', g.attributes.position.clone()); return g;
}

// One material for every car. "slot" says which kind of surface a point is.
export const carShared = { uWet: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 } };
export function carMaterial(uniforms) {
  const m = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.04, metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide });
  const u = m.userData.u = { uPaint: { value: new THREE.Color(0x9b1c1c) }, uPaint2: { value: new THREE.Color(0x14161a) }, uLights: { value: new THREE.Vector4() }, uSiren: { value: new THREE.Vector2() }, uDirt: { value: 0.1 }, uScratch: { value: 0 },
    uDim: { value: uniforms?.dim ?? new THREE.Vector4(2.4, 1.1, 0.9, 1.15) }, uArch: { value: uniforms?.arch ?? new THREE.Vector4(0, 0, 0, 0) }, uDoors: { value: uniforms?.doors ?? new THREE.Vector4() }, uGlass: { value: uniforms?.glass ?? new THREE.Vector4() }, uKind: { value: uniforms?.kind ?? new THREE.Vector4() } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, carShared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSlot; attribute vec3 aRest; flat varying float vSlot; varying vec3 vRest; varying vec3 vRestN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlot = aSlot; vRest = aRest; vRestN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
      flat varying float vSlot; varying vec3 vRest; varying vec3 vRestN;
      uniform vec3 uPaint, uPaint2; uniform vec4 uLights, uDim, uArch, uDoors, uGlass, uKind; uniform vec2 uSiren; uniform float uDirt, uScratch, uWet, uTime, uNight;
      float ch31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float cn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(ch31(i), ch31(i + vec3(1,0,0)), f.x), mix(ch31(i + vec3(0,1,0)), ch31(i + vec3(1,1,0)), f.x), f.y), mix(mix(ch31(i + vec3(0,0,1)), ch31(i + vec3(1,0,1)), f.x), mix(ch31(i + vec3(0,1,1)), ch31(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float box2(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      float cRough, cMetal, cCoat, cGroove; vec3 cGlow;
      float ln(float d, float w) { float a = fwidth(d) + 1e-5; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
      float inn(float d) { float a = fwidth(d) + 1e-5; return smoothstep(a, -a, d); }`)
      .replace('#include <map_fragment>', /* glsl */ `
      int sl = int(vSlot + 0.5); vec3 R = vRest, RN = normalize(vRestN); vec3 col = uPaint; cRough = 0.36; cMetal = 0.55; cCoat = 1.0; cGroove = 0.0; cGlow = vec3(0.0);
      float ax = abs(R.x), night = uNight; vec3 headC = vec3(1.0, 0.95, 0.86), tailC = vec3(1.0, 0.02, 0.01), turnC = vec3(1.0, 0.36, 0.0);
      float turn = R.x > 0.0 ? uLights.z : uLights.w;
      bool dark = false;
      if (sl == 20) {
        float dF = length(R.zy - uArch.xw), dR = length(R.zy - uArch.yw), arch = min(dF, dR) - uArch.z;
        if (arch < 0.0 && ax > uDim.y * 0.55) discard;
        float body = R.y, belt = uDim.z;
        if (arch < 0.028 && ax > uDim.y * 0.7 && uKind.x == 3.0) { dark = true; }
        if (body < uDoors.w + 0.085) dark = true; // the sill
        bool sideFace = abs(RN.x) > 0.62;
        if (sideFace) {
          if (uKind.x == 1.0 && R.z < uDoors.x + 0.02 && R.z > uDoors.z - 0.02) col = vec3(0.80); // police doors
          if (uKind.x == 2.0) { float b = step(0.0, sin(R.z * 26.0) * sin((R.y - 0.60) * 60.0)); if (abs(R.y - 0.655) < 0.052) col = mix(vec3(0.02), vec3(0.85), b); }
          float low = uDoors.w + 0.10, g = 0.0;
          float inDoor = step(R.z, uDoors.x + 0.004) * step(uDoors.z - 0.004, R.z);
          g = max(g, ln(R.z - uDoors.x + 0.05 * smoothstep(0.5, 0.2, R.y), 0.0035)); g = max(g, ln(R.z - uDoors.y, 0.0035)); g = max(g, ln(R.z - uDoors.z - 0.10 * smoothstep(0.75, 0.3, R.y), 0.0035)); g *= step(low, R.y); g = max(g, inDoor * ln(R.y - low, 0.0035));
          cGroove = g;
          if (box2(R.zy, vec2(uDoors.z - 0.42, belt - 0.13), vec2(0.075), 0.03) < 0.0) cGroove = max(cGroove, ln(box2(R.zy, vec2(uDoors.z - 0.42, belt - 0.13), vec2(0.072), 0.03), 0.003));
          float crease = R.y - (belt - 0.17); col *= 1.0 - 0.10 * smoothstep(0.0, -0.05, crease) * smoothstep(-0.12, -0.05, crease);
        } else if (RN.y > 0.55 && R.z > uGlass.x - 0.1) { // bonnet
          cGroove = ln(ax - uDim.y * 0.80 + 0.12 * smoothstep(uGlass.x, uDim.x, R.z), 0.0035);
        } else if (RN.y > 0.55 && R.z < uGlass.w) cGroove = ln(ax - uDim.y * 0.76, 0.0035);
        float end = uDim.x;
        if (R.z > end - 0.55 && RN.z > 0.12) { // the face of the car
          float top = uDim.z - 0.24, lean = (ax - uDim.y * 0.5) * 0.10;
          float lamp = box2(vec2(ax, R.y), vec2(uDim.y * 0.735, top + lean), vec2(uDim.y * 0.205, 0.062), 0.03);
          float grille = box2(vec2(ax, R.y), vec2(0.0, top - 0.055), vec2(uDim.y * 0.44, 0.085), 0.03);
          float lower = box2(vec2(ax, R.y), vec2(0.0, uDoors.w + 0.17), vec2(uDim.y * 0.74, 0.065), 0.03);
          if (grille < 0.0 || lower < 0.0) { dark = true; float bars = smoothstep(0.35, 0.6, abs(fract(R.y * 42.0) - 0.5) * 2.0) ; col = mix(vec3(0.005), vec3(0.09), bars * (grille < 0.0 ? 1.0 : 0.35)); cRough = 0.35; cMetal = 0.6; }
          if (abs(grille) < 0.008) { dark = true; col = vec3(0.75); cMetal = 1.0; cRough = 0.12; }
          if (lamp < 0.0) { dark = true; vec2 q = vec2((ax - uDim.y * 0.735) / (uDim.y * 0.205), (R.y - top - lean) / 0.062); vec2 p1 = vec2((abs(q.x) - 0.42) * 1.9, q.y * 0.78); float r = length(p1);
            col = mix(vec3(0.42, 0.44, 0.47), vec3(0.03), smoothstep(0.50, 0.62, r) * 0.8); cRough = 0.06; cMetal = 0.85; float drl = smoothstep(0.20, 0.08, abs(q.y + 0.78));
            cGlow = headC * uLights.x * (smoothstep(0.62, 0.0, r) * 24.0) + headC * drl * (1.5 + 5.0 * uLights.x) * step(0.001, uLights.x + 0.0) + turnC * turn * smoothstep(0.75, 0.9, q.x) * 14.0; }
          float plate = box2(R.xy, vec2(0.0, uDoors.w + 0.27), vec2(0.26, 0.055), 0.01); if (plate < 0.0) { dark = true; col = vec3(0.82); cRough = 0.5; cMetal = 0.0; if (abs(R.y - uDoors.w - 0.265) < 0.026 && ax < 0.21) col = mix(col, vec3(0.05, 0.10, 0.30), step(0.42, cn3(vec3(floor(R.x * 30.0) * 5.0 + uDim.x, floor(R.y * 90.0), floor(R.x * 130.0))))); }
        }
        if (R.z < -end + 0.45 && RN.z < -0.12) { // the back
          float top = uDim.z - 0.13; float lamp = box2(vec2(ax, R.y), vec2(uDim.y * 0.74, top), vec2(uDim.y * 0.215, 0.066), 0.03), bar = box2(vec2(ax, R.y), vec2(0.0, top + 0.02), vec2(uDim.y * 0.6, 0.012), 0.008);
          float bump = R.y - uDoors.w - 0.19; if (bump < 0.0) dark = true;
          cGroove = max(cGroove, ln(R.y - uDoors.w - 0.36, 0.004) * step(ax, uDim.y * 0.95));
          if (lamp < 0.0 || bar < 0.0) { dark = true; vec2 q = vec2((ax - uDim.y * 0.74) / (uDim.y * 0.215), (R.y - top) / 0.066); col = vec3(0.30, 0.005, 0.008); cRough = 0.08; cMetal = 0.0;
            float pat = 0.55 + 0.45 * smoothstep(0.3, 0.5, abs(fract(q.x * 3.0) - 0.5)); cGlow = tailC * pat * (uLights.x * 1.6 + uLights.y * 9.0) * (lamp < 0.0 ? 1.0 : 0.8); if (lamp < 0.0 && q.y < -0.35) { cGlow = turnC * turn * 12.0; if (q.x > 0.3) col = vec3(0.35, 0.16, 0.05); } }
          float plate = box2(R.xy, vec2(0.0, top - 0.19), vec2(0.26, 0.055), 0.01); if (plate < 0.0) { dark = true; col = vec3(0.82); cRough = 0.5; cMetal = 0.0; if (abs(R.y - top + 0.195) < 0.026 && ax < 0.21) col = mix(col, vec3(0.05, 0.10, 0.30), step(0.42, cn3(vec3(floor(R.x * 30.0) * 5.0 + uDim.x, floor(R.y * 90.0), floor(R.x * 130.0))))); cGlow = vec3(0.25) * uLights.x; }
        }
        if (dark && col == uPaint) { col = vec3(0.012); cRough = 0.62; cMetal = 0.0; }
        if (dark) cCoat = 0.0;
      } else if (sl == 21) { // windows and roof
        float roofY = uDim.w - 0.05, b = uDim.z - 0.03, h = clamp((R.y - b) / (roofY - b), 0.0, 1.0);
        float zf = mix(uGlass.x, uGlass.y, pow(h, 1.05)), zr = mix(uGlass.w, uGlass.z, pow(h, 1.1)), w = mix(uKind.y, uKind.z, pow(h, 1.25));
        float up = max(b + 0.055 - R.y, R.y - roofY + 0.075); float win = 1.0;
        if (abs(RN.x) > abs(RN.z)) { win = max(up, max(R.z - zf + 0.13, zr + (uKind.x == 3.0 ? 0.0 : 0.16) - R.z)); win = max(win, 0.035 - abs(R.z - uDoors.y)); if (uKind.x == 3.0) win = max(win, uDoors.y - R.z); cGroove = max(ln(R.y - roofY + 0.03, 0.003), ln(R.z - uDoors.y, 0.003) * step(0.0, win)); }
        else { win = max(up, ax - w + 0.085); if (uKind.x == 3.0 && R.z < 0.0) win = max(win, 0.02 - ax); }
        if (RN.y > 0.93) win = 1.0;
        if (win < 0.016) { cCoat = 0.0; if (win < 0.0) { col = vec3(0.010, 0.013, 0.014); cRough = 0.03; cMetal = 0.0; cCoat = 1.0; } else { col = vec3(0.008); cRough = 0.5; cMetal = 0.0; } }
      } else if (sl == 1) { col = uPaint2; } else if (sl == 2) { col = vec3(0.012); cRough = 0.55; cMetal = 0.0; cCoat = 0.0; } else if (sl == 3) { col = vec3(0.72); cRough = 0.18; cMetal = 1.0; cCoat = 0.0; }
      else if (sl == 4) { col = vec3(0.022); cRough = 0.75; cMetal = 0.0; cCoat = 0.0; } else if (sl == 5) { col = vec3(0.16, 0.085, 0.045); cRough = 0.6; cMetal = 0.0; cCoat = 0.0; }
      else if (sl == 6) { col = vec3(0.5); cRough = 0.08; cMetal = 0.4; cGlow = headC * (0.6 + 22.0 * uLights.x); } else if (sl == 7) { col = vec3(0.35, 0.004, 0.004); cRough = 0.1; cMetal = 0.0; cGlow = tailC * (uLights.x * 2.0 + uLights.y * 12.0); }
      else if (sl == 8) { col = vec3(0.35, 0.13, 0.02); cRough = 0.1; cMetal = 0.0; cGlow = turnC * turn * 14.0; } else if (sl == 9) { col = vec3(0.01); cRough = 0.2; cMetal = 0.0; cGlow = vec3(0.12, 0.5, 0.75) * (0.15 + 0.5 * uNight) * step(0.55, cn3(R * vec3(70.0, 90.0, 60.0))); }
      else if (sl == 10) { float tread = smoothstep(0.35, 0.5, abs(fract(atan(R.y, R.z) * 12.0) - 0.5)); col = vec3(0.014) * (0.7 + 0.5 * tread); cRough = 0.88; cMetal = 0.0; cCoat = 0.0; }
      else if (sl == 11) { col = vec3(0.52, 0.53, 0.55); cRough = 0.24; cMetal = 1.0; cCoat = 0.0; } else if (sl == 12) { col = vec3(0.6, 0.02, 0.01); cRough = 0.35; cMetal = 0.3; } else if (sl == 13) { col = vec3(0.9); cRough = 0.02; cMetal = 1.0; cCoat = 0.0; }
      else if (sl == 16) { col = vec3(0.35, 0.01, 0.01); cRough = 0.12; cMetal = 0.0; cGlow = vec3(1.0, 0.02, 0.02) * uSiren.x * 26.0; } else if (sl == 17) { col = vec3(0.01, 0.03, 0.4); cRough = 0.12; cMetal = 0.0; cGlow = vec3(0.03, 0.09, 1.0) * uSiren.y * 34.0; }
      else if (sl == 18) { col = vec3(0.9, 0.7, 0.15); cMetal = 0.0; cGlow = vec3(1.0, 0.72, 0.2) * (0.3 + 1.6 * uNight); }
      else if (sl == 22) { col = vec3(0.010, 0.014, 0.016); cRough = 0.03; cMetal = 0.0; cCoat = 1.0; } else if (sl == 23) { col = vec3(0.80); cRough = 0.32; cMetal = 0.0; }
      if (sl == 0 || sl == 1 || sl == 20 || sl == 21 || sl == 23) { float dirt = uDirt * smoothstep(0.75, 0.15, R.y) * (0.4 + 0.9 * cn3(R * 5.0)); col = mix(col, vec3(0.20, 0.17, 0.13), dirt); cRough = mix(cRough, 0.9, dirt); cCoat *= 1.0 - dirt;
        float sc = uScratch * smoothstep(0.62, 0.70, cn3(R * vec3(3.0, 22.0, 4.0)) * 0.6 + cn3(R * 9.0) * 0.4); col = mix(col, vec3(0.28), sc); cRough = mix(cRough, 0.6, sc); cCoat *= 1.0 - sc; }
      col = mix(col, vec3(0.002), cGroove); cCoat *= 1.0 - cGroove; cRough = mix(cRough, 0.9, cGroove);
      if (uWet > 0.0 && RN.y > -0.2 && sl != 10) { float d = cn3(R * 55.0) * cn3(R * 23.0 + 4.0); cRough *= 1.0 - 0.4 * uWet * smoothstep(0.30, 0.42, d); }
      diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += cGlow;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= cCoat;');
  };
  m.customProgramCacheKey = () => 'car';
  return m;
}
export const PAINTS = [0xd8d9db, 0xb9bdc2, 0x15171b, 0x4a4f57, 0x7d1a1a, 0x1c3a66, 0x274d3d, 0x8d6b3f, 0xc8c2b2, 0x2b6b87, 0xa8431f, 0x5b2b4d];
