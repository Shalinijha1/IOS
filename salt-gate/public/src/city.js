// Builds everything that stands still: ground, buildings, shops with rooms, signs, street things.
import * as THREE from 'three';
import * as L from './layout.js';
import { islandThings } from './island.js';
import { AREA, lit, NOISE, pbr, shared, texture } from './surfaces.js';

// A bag collects quads for one material. uv is in metres.
class Bag {
  constructor(win = 0) { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.w = win ? [] : null; }
  quad(a, b, c, d, n, uv, col, win) {
    const k = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); for (let q = 0; q < 4; q++) { this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]); } this.u.push(...uv); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); if (this.w) this.w.push(...win);
  }
  mesh(material, shadow = true) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); if (this.w) g.setAttribute('aWin', new THREE.Float32BufferAttribute(this.w, 4));
    g.setIndex(this.i); g.computeBoundingSphere(); const m = new THREE.Mesh(g, material); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
  }
}
const rgb = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
// a wall panel in the plane at o, with r = right (seen from outside), n = out
function frame(o, r, n) {
  const P = (x, y, z = 0) => [o[0] + r[0] * x + n[0] * z, o[1] + y, o[2] + r[2] * x + n[2] * z];
  return {
    P, n, r,
    rect(bag, x0, y0, x1, y1, col, z = 0, win) { if (x1 - x0 > 1e-3 && y1 - y0 > 1e-3) bag.quad(P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z), n, [x0, y0, x1, y0, x1, y1, x0, y1], col, win); },
    box(bag, x0, y0, x1, y1, z0, z1, col, back = false) {
      const m = [-r[0], 0, -r[2]], u = [0, 1, 0], d = [0, -1, 0];
      bag.quad(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), n, [x0, y0, x1, y0, x1, y1, x0, y1], col);
      bag.quad(P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), r, [z0, y0, z1, y0, z1, y1, z0, y1], col);
      bag.quad(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), m, [z0, y0, z1, y0, z1, y1, z0, y1], col);
      bag.quad(P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0), u, [x0, z0, x1, z0, x1, z1, x0, z1], col);
      bag.quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), d, [x0, z0, x1, z0, x1, z1, x0, z1], col);
      if (back) bag.quad(P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), [-n[0], 0, -n[2]], [x0, y0, x1, y0, x1, y1, x0, y1], col);
    },
    // an opening in the panel x0..x1, y0..y1 with a real recess; fills the wall round it
    hole(wall, x0, y0, x1, y1, a0, b0, a1, b1, depth, col, rev) {
      this.rect(wall, x0, y0, a0, y1, col); this.rect(wall, a1, y0, x1, y1, col); this.rect(wall, a0, y0, a1, b0, col); this.rect(wall, a0, b1, a1, y1, col);
      const q = (a, b, c, d, nn, w, h) => wall.quad(a, b, c, d, nn, [0, 0, w, 0, w, h, 0, h], rev ?? col), m = [-r[0], 0, -r[2]], D = -depth;
      q(P(a0, b0, 0), P(a0, b0, D), P(a0, b1, D), P(a0, b1, 0), r, depth, b1 - b0); q(P(a1, b0, D), P(a1, b0, 0), P(a1, b1, 0), P(a1, b1, D), m, depth, b1 - b0);
      q(P(a0, b0, 0), P(a1, b0, 0), P(a1, b0, D), P(a0, b0, D), [0, 1, 0], a1 - a0, depth); q(P(a0, b1, D), P(a1, b1, D), P(a1, b1, 0), P(a0, b1, 0), [0, -1, 0], a1 - a0, depth);
    },
  };
}
const SIDES = { s: [[1, 0, 0], [0, 0, 1]], n: [[-1, 0, 0], [0, 0, -1]], e: [[0, 0, -1], [1, 0, 0]], w: [[0, 0, 1], [-1, 0, 0]] };
function wallOf(b, side) { const [r, n] = SIDES[side], len = side === 's' || side === 'n' ? b.w : b.d; return { f: frame([b.x + n[0] * b.w / 2 - r[0] * len / 2, b.y0 ?? L.CURB, b.z + n[2] * b.d / 2 - r[2] * len / 2], r, n), len }; }

export function buildCity(scene, physics, quality) {
  const rnd = L.random(77), group = new THREE.Group(); scene.add(group); group.name = 'city';
  const M = {
    plaster: pbr('painted_plaster_wall', 3.2), brick: pbr('brick_wall_003', 2.6), concrete: pbr('concrete_wall_008', 4), tile: pbr('concrete_tile_facade', 4), clad: pbr('exterior_wall_cladding', 3),
    trim: lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), { key: 'trim', color: 'diffuseColor.rgb *= 0.90 + 0.14 * n2(vWorld.xz * 1.7 + vWorld.y * 2.3) - 0.10 * smoothstep(0.5, 0.9, fbm(vec2(vWorld.x + vWorld.z, vWorld.y * 0.25) * 1.4));' }),
    metal: lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.75 }), { key: 'metal' }),
    roof: pbr('grey_roof_01', 4), tiles: pbr('clay_roof_tiles', 2.4), walk: pbr('concrete_pavement', 3.0, {}, { key: 'walk', color: 'diffuseColor.rgb *= 0.82 + 0.35 * fbm(vWorld.xz * 0.16);' }), brickwalk: pbr('brick_pavement_02', 2.2), wood: pbr('old_wood_floor', 2.4), floor: pbr('large_floor_tiles_02', 2.4), granite: pbr('granite_tile', 3),
    yard: pbr('asphalt_02', 5), grass: null, window: windowMaterial(), glass: null, glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true }),
  };
  M.grass = pbr('leafy_grass', 3.4, {}, { key: 'grass', color: 'diffuseColor.rgb *= vec3(0.60, 0.92, 0.42) * (0.6 + 0.7 * fbm(vWorld.xz * 0.12));' });
  M.glass = lit(new THREE.MeshStandardMaterial({ color: 0x9fb6b4, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false }), { key: 'glass', inside: false });
  M.glow = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), { key: 'glow', wet: false, glow: 'totalEmissiveRadiance += vColor.rgb * (0.55 + 1.7 * uNight);' });
  const chunks = new Map(); // 2 x 2 blocks of streets are one chunk, so that what is out of sight is not drawn
  const bags = (x, z) => { const k = `${Math.floor((x + 300) / 160)},${Math.floor((z + 230) / 130)}`; if (!chunks.has(k)) chunks.set(k, new Proxy({}, { get: (o, n) => (o[n] ??= new Bag(n === 'window')) })); return chunks.get(k); };
  const signs = [], solid = (x, y, z, hx, hy, hz, ry = 0) => physics.fixedBox(x, y, z, hx, hy, hz, ry);
  const WALL = { deco: 'plaster', brick: 'brick', flats: 'plaster', concrete: 'concrete', glass: 'tile', works: 'clad' };

  function building(b) {
    const B = bags(b.x, b.z), wall = B[WALL[b.style]], T = B.trim, col = rgb(b.tint), light = rgb(0xf4f1ea), dark = rgb(0x1c1f22), acc = rgb(new THREE.Color().setHSL(b.hue ?? 0.5, 0.35, 0.52).getHex()), H = b.floors * b.floorH; b.H = H; b.y0 = L.CURB;
    const neighbours = L.buildings.filter((o) => o !== b && Math.abs(o.x - b.x) <= (o.w + b.w) / 2 + 0.6 && Math.abs(o.z - b.z) <= (o.d + b.d) / 2 + 0.6);
    for (const side of ['s', 'n', 'e', 'w']) {
      const { f, len } = wallOf(b, side), front = side === b.front, mine = SIDES[side][1];
      const nb = neighbours.find((o) => mine[0] ? Math.sign(o.x - b.x) === mine[0] && Math.abs(o.z - b.z) < 6 : Math.sign(o.z - b.z) === mine[2] && Math.abs(o.x - b.x) < 6);
      const blind = nb ? Math.min(b.floors, Math.ceil((nb.floors * nb.floorH + 0.5) / b.floorH)) : 0;
      const want = b.style === 'glass' ? 1.9 : b.style === 'concrete' ? 3.2 : b.style === 'works' ? 5.5 : 3.6, n = Math.max(1, Math.round(len / want)), bay = len / n;
      for (let fl = 0; fl < b.floors; fl++) {
        const y0 = fl * b.floorH, y1 = y0 + b.floorH;
        if (fl < blind) { f.rect(wall, 0, y0, len, y1, col); continue; }
        if (fl === 0 && front) { if (b.room) shopFront(b, f, len, B, wall, col); else ground(b, f, len, B, wall, col, acc); continue; }
        if (fl === 0 && b.style !== 'glass' && !b.room) { // back and sides on the ground: service doors
          for (let k = 0; k < n; k++) if (k % 3 === 1 && bay > 2.4) { f.hole(wall, k * bay, y0, (k + 1) * bay, y1, k * bay + bay / 2 - 0.55, y0 + 0.001, k * bay + bay / 2 + 0.55, y0 + 2.15, 0.15, col); f.rect(B.metal, k * bay + bay / 2 - 0.55, y0, k * bay + bay / 2 + 0.55, y0 + 2.15, rgb(0x59636a), -0.15); } else f.rect(wall, k * bay, y0, (k + 1) * bay, y1, col);
          continue;
        }
        if (b.room && fl === 0) { f.rect(wall, 0, y0, len, y1, col); continue; }
        for (let k = 0; k < n; k++) {
          const x0 = k * bay, x1 = x0 + bay, seed = Math.floor(rnd() * 97) + rnd() * 0.9;
          const win = (a0, b0, a1, b1, d, room = bay, kind = 0) => { const s = seed + kind * 100, w = [a0 - x0 + (room - bay) / 2, b0 - y0, room, s], h = b.floorH; f.rect(B.window, a0, b0, a1, b1, [h / 5, 0, 0], -d, [w[0], w[1], room, s, w[0] + a1 - a0, w[1], room, s, w[0] + a1 - a0, b1 - y0, room, s, w[0], b1 - y0, room, s]); };
          if (b.style === 'glass') { win(x0, y0 + 0.75, x1, y1 - 0.02, 0.05, bay * 2); f.rect(B.tile, x0, y0, x1, y0 + 0.75, rgb(b.tint, 0.55)); f.box(B.metal, x0 - 0.035, y0, x0 + 0.035, y1, -0.05, 0.11, rgb(0x8b959b)); if (k === 0) f.box(B.metal, 0, y0 + 0.70, len, y0 + 0.77, -0.05, 0.07, rgb(0x8b959b)); }
          else if (b.style === 'concrete') { f.hole(wall, x0, y0, x1, y1, x0 + 0.22, y0 + 1.0, x1 - 0.22, y1 - 0.45, 0.38, col); win(x0 + 0.22, y0 + 1.0, x1 - 0.22, y1 - 0.45, 0.38); f.box(B.metal, (x0 + x1) / 2 - 0.03, y0 + 1.0, (x0 + x1) / 2 + 0.03, y1 - 0.45, -0.38, -0.32, rgb(0x3a4045)); }
          else if (b.style === 'works') { if (k % 2) { f.hole(wall, x0, y0, x1, y1, x0 + 0.6, y1 - 2.6, x1 - 0.6, y1 - 1.3, 0.12, col); win(x0 + 0.6, y1 - 2.6, x1 - 0.6, y1 - 1.3, 0.12); } else f.rect(wall, x0, y0, x1, y1, col); }
          else {
            const flat = b.style === 'flats' && (front || side === 'n' || side === 's'), w = b.style === 'brick' ? 1.25 : flat ? 2.3 : 1.9, lo = flat ? 0.05 : b.style === 'brick' ? 0.75 : 0.95, hi = flat ? 2.35 : b.style === 'brick' ? 2.65 : 2.45, a0 = (x0 + x1 - w) / 2, a1 = a0 + w;
            f.hole(wall, x0, y0, x1, y1, a0, y0 + lo, a1, y0 + hi, 0.20, col, light); win(a0, y0 + lo, a1, y0 + hi, 0.20);
            const fr = b.style === 'brick' ? rgb(0x2a2d2e) : light; // window frame and bars
            f.box(T, a0, y0 + lo, a0 + 0.06, y0 + hi, -0.2, -0.14, fr); f.box(T, a1 - 0.06, y0 + lo, a1, y0 + hi, -0.2, -0.14, fr); f.box(T, a0, y0 + hi - 0.06, a1, y0 + hi, -0.2, -0.14, fr); f.box(T, (a0 + a1) / 2 - 0.025, y0 + lo, (a0 + a1) / 2 + 0.025, y0 + hi, -0.2, -0.15, fr); if (b.style === 'brick') f.box(T, a0, y0 + (lo + hi) / 2 - 0.03, a1, y0 + (lo + hi) / 2 + 0.03, -0.2, -0.13, fr);
            if (!flat) f.box(T, a0 - 0.1, y0 + lo - 0.09, a1 + 0.1, y0 + lo, 0, 0.12, light);
            if (b.style === 'brick') f.box(T, a0 - 0.12, y0 + hi, a1 + 0.12, y0 + hi + 0.22, 0, 0.05, light);
            if (flat && front) { f.box(T, x0 + 0.25, y0 - 0.14, x1 - 0.25, y0 + 0.02, 0, 1.25, light, true); for (const [p, q, z0, z1] of [[x0 + 0.25, x1 - 0.25, 1.2, 1.24], [x0 + 0.25, x0 + 0.29, 0, 1.2], [x1 - 0.29, x1 - 0.25, 0, 1.2]]) f.box(B.metal, p, y0 + 0.98, q, y0 + 1.03, z0, z1, dark, true); for (let r = x0 + 0.33; r < x1 - 0.3; r += 0.14) f.box(B.metal, r, y0 + 0.02, r + 0.018, y0 + 0.98, 1.205, 1.225, dark, true); }
            else if (front && rnd() < 0.10) { f.box(T, a0 + 0.25, y0 + lo - 0.42, a0 + 0.95, y0 + lo + 0.02, 0.0, 0.42, rgb(0xcfd0cb)); f.box(T, a0 + 0.30, y0 + lo - 0.37, a0 + 0.90, y0 + lo - 0.04, 0.42, 0.43, rgb(0x4b4f50)); } // air conditioner
          }
        }
        if (b.style === 'deco' && front) { f.box(T, 0, y0 + 2.62, len, y0 + 2.74, 0, 0.5, light, true); f.box(T, 0, y0 + 0.70, len, y0 + 0.80, 0, 0.05, acc); }
        if (b.style === 'concrete' && fl % 5 === 0) f.box(T, 0, y0 - 0.1, len, y0 + 0.2, 0, 0.12, rgb(0xd5d2ca));
      }
      // the top edge
      const par = b.style === 'glass' ? 1.4 : 0.9, wc = b.style === 'glass' ? rgb(b.tint, 0.6) : col; f.box(wall, 0, H, len, H + par, -0.25, 0, wc, true); f.box(T, -0.05, H + par, len + 0.05, H + par + 0.1, -0.32, 0.09, light, true);
      if (b.style === 'brick') { f.box(T, -0.1, H - 0.25, len + 0.1, H + 0.02, 0, 0.35, light, true); for (let x = 0.5; x < len; x += 0.9) f.box(T, x, H - 0.55, x + 0.2, H - 0.25, 0, 0.26, light, true); }
      if (b.style === 'deco' && front) { // the stepped crown with the neon sign
        const m = len / 2, w = Math.min(3.2, len * 0.16); f.box(wall, m - w, b.floorH + 0.3, m + w, H + 1.8, 0, 0.42, col, true); f.box(T, m - w * 0.65, b.floorH + 0.3, m + w * 0.65, H + 2.8, 0.1, 0.62, light, true); f.box(T, m - w * 0.3, b.floorH + 0.3, m + w * 0.3, H + 3.7, 0.2, 0.74, acc, true);
        const c = new THREE.Color().setHSL(b.hue, 1, 0.55); for (const x of [m - w - 0.06, m + w + 0.06]) f.box(B.glow, x - 0.03, b.floorH + 0.4, x + 0.03, H + 1.7, 0.42, 0.48, [c.r, c.g, c.b], true); f.box(B.glow, 0.1, H + 0.99, len - 0.1, H + 1.05, 0.09, 0.15, [c.r, c.g, c.b], true);
        if (b.neon) { const h = Math.min(H - b.floorH + 0.6, 1.0 * b.neon.length); signs.push({ f, x: m, y: b.floorH + 0.6 + h / 2 + 0.2, z: 0.76, w: 1.5, h, text: b.neon, hue: b.hue, up: true, b }); }
      }
    }
    // roof
    const y = L.CURB + H, R = B.roof, k = R; k.quad([b.x - b.w / 2, y, b.z + b.d / 2], [b.x + b.w / 2, y, b.z + b.d / 2], [b.x + b.w / 2, y, b.z - b.d / 2], [b.x - b.w / 2, y, b.z - b.d / 2], [0, 1, 0], [0, 0, b.w, 0, b.w, b.d, 0, b.d], [1, 1, 1]);
    const F = (x, z) => frame([x, y, z], [1, 0, 0], [0, 0, 1]); const nA = 1 + Math.floor(b.w * b.d / 170);
    for (let q = 0; q < nA; q++) { const x = b.x + (rnd() - 0.5) * (b.w - 5), z = b.z + (rnd() - 0.5) * (b.d - 5), w = 1 + rnd() * 1.6, h = 0.9 + rnd() * 0.9; F(x, z).box(B.metal, -w / 2, 0.15, w / 2, h, -0.6, 0.6, rgb(0xb4b8b8), true); F(x, z).box(T, -w / 2 + 0.1, h, w / 2 - 0.1, h + 0.06, -0.45, 0.45, rgb(0x33373a)); }
    F(b.x + b.w * 0.2, b.z - b.d * 0.15).box(wall, -1.6, 0, 1.6, 2.6, -1.4, 1.4, col, true);
    if (b.style === 'glass' || b.style === 'concrete') { F(b.x, b.z).box(B.tile, -b.w * 0.28, 0, b.w * 0.28, 4.2, -b.d * 0.25, b.d * 0.25, rgb(b.tint, 0.7), true); F(b.x, b.z).box(B.metal, -0.08, 4.2, 0.08, 4.2 + 6 + (b.floors % 5) * 1.5, -0.08, 0.08, rgb(0x8a8f92), true); F(b.x, b.z).box(B.glow, -0.16, 10.2 + (b.floors % 5) * 1.5, 0.16, 10.5 + (b.floors % 5) * 1.5, -0.16, 0.16, [1, 0.03, 0.02], true); }
    if (!b.room) solid(b.x, L.CURB + H / 2, b.z, b.w / 2, H / 2, b.d / 2); else room(b, B);
  }

  // The ground floor of a normal building: entrance, shop windows, awnings, a sign.
  function ground(b, f, len, B, wall, col, acc) {
    const H = b.floorH, T = B.trim, n = Math.max(2, Math.round(len / 4.6)), bay = len / n, mid = Math.floor(n / 2), dark = rgb(0x202427), light = rgb(0xf4f1ea);
    if (b.style === 'works') { for (let k = 0; k < Math.round(len / 7); k++) { const bw = len / Math.round(len / 7), x0 = k * bw, x1 = x0 + bw; if (k % 2 === 0) { f.hole(wall, x0, 0, x1, H, x0 + 1, 0.001, x1 - 1, 4.6, 0.25, col); for (let y = 0; y < 4.6; y += 0.23) f.box(B.metal, x0 + 1, y, x1 - 1, y + 0.19, -0.25, -0.2, rgb(0x8f979a)); f.box(T, x0 + 0.8, 0, x0 + 1, 4.8, 0, 0.1, rgb(0xd8a01a)); f.box(T, x1 - 1, 0, x1 - 0.8, 4.8, 0, 0.1, rgb(0xd8a01a)); } else f.rect(wall, x0, 0, x1, H, col); } return; }
    for (let k = 0; k < n; k++) {
      const x0 = k * bay, x1 = x0 + bay, seed = 100 + Math.floor(rnd() * 97) + rnd() * 0.9;
      const win = (a0, b0, a1, b1, d) => f.rect(B.window, a0, b0, a1, b1, [H / 5, 0, 0], -d, [a0 - x0, b0, bay, seed, a1 - x0, b0, bay, seed, a1 - x0, b1, bay, seed, a0 - x0, b1, bay, seed]);
      const top = H - 0.62;
      if (k === mid) { f.hole(B.granite, x0, 0, x1, H, x0 + 0.5, 0.001, x1 - 0.5, top, 0.9, rgb(0xb9b2a8)); win(x0 + 0.5, 0, x1 - 0.5, top, 0.9); for (const x of [x0 + 0.5, (x0 + x1) / 2 - 0.04, x1 - 0.58]) f.box(B.metal, x, 0, x + 0.08, top, -0.9, -0.82, rgb(0xb08d57)); f.box(B.metal, x0 + 0.5, 2.2, x1 - 0.5, 2.28, -0.9, -0.82, rgb(0xb08d57)); f.box(B.glow, x0 + 1, top - 0.05, x1 - 1, top - 0.02, -0.6, -0.4, [1, 0.8, 0.55]); }
      else { f.hole(B.granite, x0, 0, x1, H, x0 + 0.28, 0.45, x1 - 0.28, top, 0.28, rgb(b.tint, 0.62)); win(x0 + 0.28, 0.45, x1 - 0.28, top, 0.28); for (const x of [x0 + 0.28, (x0 + x1) / 2 - 0.03, x1 - 0.34]) f.box(B.metal, x, 0.45, x + 0.06, top, -0.28, -0.2, dark);
        if (b.style !== 'glass' && b.style !== 'concrete' && (seed | 0) % 3) awning(f, B, x0 + 0.2, x1 - 0.2, top + 0.12, (seed | 0) % 2 ? acc : rgb(0x8c2f2a)); }
    }
    f.box(T, 0, H - 0.12, len, H + 0.08, 0, 0.16, light, true);
    if (b.neon) { const x = (mid + 0.5) * bay, w = Math.min(bay * 0.9 + 1.2, 0.42 * b.neon.length + 0.6); f.box(T, x - w / 2 - 0.1, H - 0.70, x + w / 2 + 0.1, H - 0.02, 0.0, 0.2, rgb(0x111316), true); signs.push({ f, x, y: H - 0.36, z: 0.215, w, h: 0.56, text: b.neon, hue: (b.hue + 0.15) % 1, b }); }
  }
  function awning(f, B, x0, x1, y, col) { const n = Math.round((x1 - x0) / 0.42), w = (x1 - x0) / n, light = rgb(0xf1ece0); for (let i = 0; i < n; i++) { const a = x0 + i * w, c = i % 2 ? light : col, k = Math.SQRT1_2; const up = [f.n[0] * k, k, f.n[2] * k], dn = up.map((v) => -v); B.trim.quad(f.P(a, y - 0.75, 1.25), f.P(a + w, y - 0.75, 1.25), f.P(a + w, y, 0.02), f.P(a, y, 0.02), up, [0, 0, 1, 0, 1, 1, 0, 1], c); B.trim.quad(f.P(a + w, y - 0.76, 1.25), f.P(a, y - 0.76, 1.25), f.P(a, y - 0.01, 0.02), f.P(a + w, y - 0.01, 0.02), dn, [0, 0, 1, 0, 1, 1, 0, 1], c); B.trim.quad(f.P(a, y - 0.95, 1.25), f.P(a + w, y - 0.95, 1.25), f.P(a + w, y - 0.75, 1.25), f.P(a, y - 0.75, 1.25), f.n, [0, 0, 1, 0, 1, 1, 0, 1], c); } }

  // A shop or home that you can walk into: open door, real glass, a room behind it.
  function shopFront(b, f, len, B, wall, col) {
    const H = b.floorH, m = len / 2, garage = b.kind === 'garage', dw = garage ? 2.9 : 0.85, dh = garage ? 4.4 : 2.45, top = garage ? 4.9 : H - 0.62, dark = rgb(0x24282b);
    f.rect(wall, 0, top, len, H, col); f.box(wall, 0, 0, 0.6, top, -0.25, 0, col, true); f.box(wall, len - 0.6, 0, len, top, -0.25, 0, col, true);
    const posts = garage ? [] : [0.6, len * 0.22, m - dw - 0.08, m + dw, len * 0.78, len - 0.68];
    if (garage) { f.box(wall, 0.6, 0, m - dw, top, -0.25, 0, col, true); f.box(wall, m + dw, 0, len - 0.6, top, -0.25, 0, col, true); f.box(B.trim, m - dw - 0.2, 0, m - dw, dh + 0.2, 0, 0.12, rgb(0xd8a01a), true); f.box(B.trim, m + dw, 0, m + dw + 0.2, dh + 0.2, 0, 0.12, rgb(0xd8a01a), true); }
    else {
      for (const x of posts) f.box(B.metal, x, 0, x + 0.08, top, -0.16, -0.06, dark, true);
      f.box(B.trim, 0.6, 0, m - dw, 0.35, -0.2, -0.02, dark, true); f.box(B.trim, m + dw, 0, len - 0.6, 0.35, -0.2, -0.02, dark, true); f.box(B.metal, m - dw, dh, m + dw, dh + 0.08, -0.16, -0.06, dark, true);
      const white = [1, 1, 1]; f.rect(B.glass, 0.6, 0.35, m - dw, top, white, -0.1); f.rect(B.glass, m + dw, 0.35, len - 0.6, top, white, -0.1); f.rect(B.glass, m - dw, dh, m + dw, top, white, -0.1);
      // the open door leaf, folded into the room
      const [r, n] = [f.r, f.n]; const d = frame(f.P(m + dw, 0, -0.12), [-n[0], 0, -n[2]], [-r[0], 0, -r[2]]); d.box(B.metal, 0, 0, 0.06, dh, -0.04, 0, dark, true); d.box(B.metal, dw * 1.5 - 0.06, 0, dw * 1.5, dh, -0.04, 0, dark, true); d.box(B.metal, 0, dh - 0.06, dw * 1.5, dh, -0.04, 0, dark, true); d.box(B.metal, 0, 0, dw * 1.5, 0.12, -0.04, 0, dark, true); d.rect(B.glass, 0.06, 0.12, dw * 1.5 - 0.06, dh, white, -0.02);
      awning(f, B, 0.7, m - dw - 0.4, H - 0.4, rgb(new THREE.Color().setHSL(b.hue, 0.5, 0.4).getHex())); awning(f, B, m + dw + 0.4, len - 0.7, H - 0.4, rgb(new THREE.Color().setHSL(b.hue, 0.5, 0.4).getHex()));
      for (const [a, c] of [[0.6, m - dw], [m + dw, len - 0.6]]) { const p = f.P((a + c) / 2, top / 2, -0.1); solid(p[0], p[1], p[2], (c - a) / 2, top / 2, 0.06); }
    }
    const w = 0.5 * b.neon.length + 0.8, sh = garage ? 1.0 : 0.62; f.box(B.trim, m - w / 2, H - sh - 0.02, m + w / 2, H + 0.02, 0, 0.22, rgb(0x111316), true); signs.push({ f, x: m, y: H - sh / 2, z: 0.235, w, h: sh * 0.92, text: b.neon, hue: b.hue, b });
  }
  function room(b, B) {
    const H = b.floorH, y = L.CURB, x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, zf = b.z + b.d / 2, garage = b.kind === 'garage', deep = garage ? b.d - 0.4 : b.kind === 'home' ? 11 : 13, zb = zf - deep, c = garage ? 5.6 : H - 0.35; b.inside = { x0: x0 + 0.25, x1: x1 - 0.25, z0: zb, z1: zf, top: c };
    const floor = { home: B.wood, clothes: B.wood, food: B.floor, garage: B.concrete }[b.kind], paint = { home: rgb(0xdfe6e0), clothes: rgb(0xe9ddd0), food: rgb(0xe9ecec), garage: rgb(0x9aa0a0) }[b.kind], W = garage ? B.concrete : B.plaster;
    const F = frame([x0, y, zb], [1, 0, 0], [0, 0, 1]), w = b.w; F.rect(W, 0, 0, w, c, paint);
    const lf = frame([x0 + 0.25, y, zf], [0, 0, -1], [1, 0, 0]), rf = frame([x1 - 0.25, y, zb], [0, 0, 1], [-1, 0, 0]); lf.rect(W, 0, 0, deep, c, paint); rf.rect(W, 0, 0, deep, c, paint);
    floor.quad([x0, y + 0.012, zf], [x1, y + 0.012, zf], [x1, y + 0.012, zb], [x0, y + 0.012, zb], [0, 1, 0], [0, 0, w, 0, w, deep, 0, deep], [0.85, 0.85, 0.85]); B.trim.quad([x0, y + c, zb], [x1, y + c, zb], [x1, y + c, zf], [x0, y + c, zf], [0, -1, 0], [0, 0, w, 0, w, deep, 0, deep], rgb(0xf0efec));
    for (const s of [F, lf, rf]) s.box(B.trim, 0, 0, s === F ? w : deep, 0.12, 0, 0.025, rgb(0xf4f1ea));
    for (let i = 0; i < (garage ? 4 : 3); i++) { const lx = x0 + w * (i + 0.5) / (garage ? 4 : 3); F.box(B.glow, lx - x0 - 0.1, c - 0.06, lx - x0 + 0.1, c - 0.01, 1.6, deep - 1.6, [1, 0.93, 0.8]); }
    const h = L.CURB + b.floors * b.floorH, back = b.d - deep;
    solid(x0 + 0.12, h / 2, b.z, 0.13, h / 2, b.d / 2); solid(x1 - 0.12, h / 2, b.z, 0.13, h / 2, b.d / 2); if (back > 0.3) solid(b.x, h / 2, zb - back / 2, b.w / 2, h / 2, back / 2); else solid(b.x, h / 2, zb - 0.1, b.w / 2, h / 2, 0.1); solid(b.x, (y + c + h) / 2 + 0.05, zf - deep / 2, b.w / 2, (h - y - c) / 2, deep / 2);
    if (garage) for (const s of [-1, 1]) { const a = b.w / 2 - 2.9; solid(b.x + s * (2.9 + a / 2), y + 2.4, zf - 0.12, a / 2, 2.4, 0.13); }
    furnish(b, B, F, lf, rf, deep, c);
  }
  function furnish(b, B, F, lf, rf, deep, c) {
    const T = B.trim, box = (f, x0, y0, x1, y1, z0, z1, col, hard = true) => { f.box(T, x0, y0, x1, y1, z0, z1, rgb(col), true); if (hard) { const p = f.P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), al = Math.abs(f.r[0]) > 0.5; solid(p[0], p[1], p[2], al ? (x1 - x0) / 2 : (z1 - z0) / 2, (y1 - y0) / 2, al ? (z1 - z0) / 2 : (x1 - x0) / 2); } }, w = b.w;
    const goods = (f, x0, x1, y, z, n) => { for (let i = 0; i < n; i++) { const a = x0 + (x1 - x0) * (i + 0.1) / n, e = (x1 - x0) / n * 0.78, h = 0.14 + rnd() * 0.16; f.box(T, a, y, a + e, y + h, z, z + 0.16, rgb(new THREE.Color().setHSL(rnd(), 0.55, 0.45).getHex())); } };
    if (b.kind === 'food') {
      for (const f of [lf, rf]) { f.box(T, 1.6, 0, deep - 0.6, 2.1, 0, 0.05, rgb(0xd7dadb)); for (const y of [0.15, 0.6, 1.05, 1.5, 1.95]) { box(f, 1.6, y, deep - 0.6, y + 0.04, 0, 0.42, 0xe9ecec, y < 0.2); if (y < 1.9) goods(f, 1.7, deep - 0.7, y + 0.04, 0.2, 34); } }
      for (const x of [w * 0.32, w * 0.55]) { for (const y of [0.12, 0.55, 0.98, 1.4]) { F.box(T, x, y, x + 0.95, y + 0.04, 2.8, 8.2, rgb(0xe9ecec), true); if (y < 1.3) for (let z = 2.9; z < 8; z += 0.30) for (const s of [0, 1]) { const h = 0.16 + rnd() * 0.18; F.box(T, x + 0.05 + s * 0.45, y + 0.04, x + 0.42 + s * 0.45, y + 0.04 + h, z, z + 0.24, rgb(new THREE.Color().setHSL(rnd(), 0.6, 0.45).getHex())); } } F.box(B.metal, x + 0.45, 0, x + 0.5, 1.5, 2.8, 8.2, rgb(0xaab0b2), true); solid(b.x - w / 2 + x + 0.47, 0.9, b.z + b.d / 2 - deep + 5.5, 0.48, 0.75, 2.7); }
      box(F, w * 0.78, 0, w * 0.86, 1.02, 7.6, 11, 0x7d4e2c); box(F, w * 0.775, 1.02, w * 0.865, 1.07, 7.5, 11.1, 0xf0ede6, false); F.box(B.metal, w * 0.80, 1.07, w * 0.84, 1.35, 8.4, 8.8, rgb(0x2a2d30), true);
      for (let x = 1.5; x < w - 2; x += 1.25) { F.box(B.metal, x, 0, x + 1.18, 2.2, 0, 0.7, rgb(0x33383b), true); F.box(B.glow, x + 0.06, 0.2, x + 1.12, 2.1, 0.70, 0.71, [0.55, 0.75, 0.85]); goods(F, x + 0.1, x + 1.1, 0.55, 0.72, 7); goods(F, x + 0.1, x + 1.1, 1.05, 0.72, 7); goods(F, x + 0.1, x + 1.1, 1.55, 0.72, 7); }
      solid(b.x, 1.1, b.z + b.d / 2 - deep + 0.36, w / 2, 1.1, 0.36); b.counter = { x: b.x - w / 2 + w * 0.88 + 0.35, z: b.z + b.d / 2 - deep + 9.3, h: -Math.PI / 2 };
    } else if (b.kind === 'clothes') {
      for (const f of [lf, rf]) { f.box(B.metal, 1.4, 1.75, deep - 1, 1.79, 0.32, 0.36, rgb(0xb08d57), true); for (let x = 1.5; x < deep - 1.1; x += 0.11 + rnd() * 0.05) { const col = new THREE.Color().setHSL(rnd(), 0.35, 0.25 + rnd() * 0.5).getHex(); f.box(T, x, 0.95 - rnd() * 0.3, x + 0.045, 1.70, 0.12, 0.56, rgb(col), true); } f.box(T, 1.2, 2.2, deep - 0.8, 2.25, 0, 0.5, rgb(0x7d4e2c), true); }
      for (const x of [w * 0.3, w * 0.62]) { box(F, x, 0, x + 1.6, 0.78, 4.2, 6.6, 0x8a5a34); for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) F.box(T, x + 0.1 + (i % 2) * 0.75, 0.78 + k * 0.035, x + 0.75 + (i % 2) * 0.75, 0.81 + k * 0.035, 4.35 + (i >> 1) * 1.1, 5.2 + (i >> 1) * 1.1, rgb(new THREE.Color().setHSL(i * 0.21 + b.hue, 0.4, 0.35 + k * 0.05).getHex()), true); }
      box(F, w * 0.38, 0, w * 0.62, 1.05, 1.5, 2.1, 0x2b2f33); F.box(B.metal, w * 0.1, 0.3, w * 0.22, 2.3, 0.02, 0.05, rgb(0xdfe8ea)); F.box(B.metal, w * 0.78, 0.3, w * 0.9, 2.3, 0.02, 0.05, rgb(0xdfe8ea)); b.counter = { x: b.x, z: b.z + b.d / 2 - deep + 0.9, h: 0 };
    } else if (b.kind === 'home') {
      box(F, 0.6, 0.0, 2.7, 0.32, 0.4, 2.5, 0x6b4a33); F.box(T, 0.65, 0.32, 2.65, 0.56, 0.45, 2.45, rgb(0xf3f1ec), true); F.box(T, 0.65, 0.56, 2.65, 0.61, 1.2, 2.5, rgb(0x2f5a6b), true); for (const x of [0.75, 1.75]) F.box(T, x, 0.56, x + 0.8, 0.70, 0.5, 0.95, rgb(0xffffff), true); F.box(T, 0.55, 0, 2.75, 1.05, 0.30, 0.40, rgb(0x54382a), true); // bed
      box(rf, 2.2, 0, 7.0, 0.90, 0, 0.62, 0xe5e6e2); rf.box(T, 2.2, 0.90, 7.0, 0.94, 0, 0.65, rgb(0x2a2c2e), true); rf.box(T, 2.2, 1.5, 7.0, 2.3, 0, 0.36, rgb(0xe5e6e2), true); rf.box(B.metal, 1.2, 0, 2.05, 1.95, 0, 0.68, rgb(0xb9bec0), true); // kitchen
      box(lf, 1.8, 0, 4.4, 0.42, 1.0, 1.95, 0x37474f); lf.box(T, 1.8, 0.42, 4.4, 0.85, 0.85, 1.1, rgb(0x37474f), true); lf.box(T, 1.6, 0, 1.85, 0.62, 0.85, 1.95, rgb(0x37474f), true); lf.box(T, 4.35, 0, 4.6, 0.62, 0.85, 1.95, rgb(0x37474f), true); // sofa
      F.box(T, 5.5, 0.012, 9.5, 0.03, 3.6, 7.0, rgb(0x9c4a3a)); F.box(T, 9.0, 1.2, 11.2, 2.4, 0.02, 0.05, rgb(0x151618)); F.box(B.glow, 9.05, 1.25, 11.15, 2.35, 0.05, 0.055, [0.10, 0.22, 0.38]); box(F, 8.7, 0, 11.5, 0.5, 0.05, 0.5, 0x54382a);
    } else {
      for (const f of [lf, rf]) { box(f, 5, 0, 12, 0.9, 0, 0.7, 0x39424a); f.box(T, 5, 0.9, 12, 0.95, 0, 0.75, rgb(0x8a5a34), true); f.box(T, 5.2, 1.4, 11.8, 2.4, 0.02, 0.05, rgb(0x2a4a5a)); for (let x = 5.4; x < 11.6; x += 0.32) f.box(B.metal, x, 1.5 + rnd() * 0.3, x + 0.05, 2.2, 0.05, 0.08, rgb(0xc3c8ca)); }
      for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) F.box(T, 1 + i * 0.75, k * 0.24, 1.66 + i * 0.75, k * 0.24 + 0.22, 0.1, 0.76, rgb(0x141516), true); box(F, b.w - 5, 0, b.w - 2, 1.7, 0.1, 0.7, 0xa62b20); F.box(T, b.w / 2 - 2.4, 0.013, b.w / 2 - 2.3, 0.02, 3, 21, rgb(0xd8a01a)); F.box(T, b.w / 2 + 2.3, 0.013, b.w / 2 + 2.4, 0.02, 3, 21, rgb(0xd8a01a));
    }
  }

  // Family houses with a pitched roof and a porch.
  function house(h) {
    const B = bags(h.x, h.z), H = h.floors * 3, col = rgb(h.tint), light = rgb(0xf4f1ea), T = B.trim, b = { ...h, y0: L.CURB };
    for (const side of ['s', 'n', 'e', 'w']) {
      const { f, len } = wallOf(b, side), n = Math.round(len / 3.4), bay = len / n, front = side === h.front, wall = B.plaster; f.box(B.granite, -0.05, 0, len + 0.05, 0.3, 0, 0.06, rgb(0x9a958c));
      for (let fl = 0; fl < h.floors; fl++) for (let k = 0; k < n; k++) { const x0 = k * bay, x1 = x0 + bay, y0 = fl * 3, seed = Math.floor(rnd() * 97) + 0.4, door = front && fl === 0 && k === 1, a0 = (x0 + x1) / 2 - (door ? 0.5 : 0.8), a1 = (x0 + x1) / 2 + (door ? 0.5 : 0.8), lo = door ? 0.3 : 0.95, hi = 2.35;
        f.hole(wall, x0, y0, x1, y0 + 3, a0, y0 + lo, a1, y0 + hi, 0.16, col, light); if (door) f.rect(T, a0, y0 + lo, a1, y0 + hi, rgb(new THREE.Color().setHSL((h.x * 0.013 + 9) % 1, 0.45, 0.3).getHex()), -0.16); else f.rect(B.window, a0, y0 + lo, a1, y0 + hi, [0.6, 0, 0], -0.16, [a0 - x0, lo, bay, seed, a1 - x0, lo, bay, seed, a1 - x0, hi, bay, seed, a0 - x0, hi, bay, seed]);
        f.box(T, a0 - 0.1, y0 + hi, a1 + 0.1, y0 + hi + 0.12, 0, 0.05, light); f.box(T, a0 - 0.1, y0 + lo - 0.1, a1 + 0.1, y0 + lo, 0, 0.09, light); if (!door) f.box(T, (a0 + a1) / 2 - 0.025, y0 + lo, (a0 + a1) / 2 + 0.025, y0 + hi, -0.16, -0.12, light); }
      if (front) { f.box(T, 0.4, 0, len * 0.62, 0.28, 0, 2.2, rgb(0xb9b2a6)); f.box(T, 0.2, 2.65, len * 0.62 + 0.2, 2.82, 0, 2.4, light, true); for (const x of [0.5, len * 0.3, len * 0.6]) f.box(T, x, 0.28, x + 0.14, 2.65, 2.0, 2.14, light, true); const p = f.P(len * 0.31 + 0.2, 0.14, 1.1); solid(p[0], p[1], p[2], len * 0.31 - 0.2, 0.14, 1.1); }
    }
    const e = 0.55, y = L.CURB + H, x0 = h.x - h.w / 2 - e, x1 = h.x + h.w / 2 + e, z0 = h.z - h.d / 2 - e, z1 = h.z + h.d / 2 + e, r = h.d * 0.29, m = h.z, hip = h.d / 2, nl = Math.hypot(r, h.d / 2 + e), ny = (h.d / 2 + e) / nl, nz = r / nl, R = B.tiles, one = [1, 1, 1];
    R.quad([x0, y, z1], [x1, y, z1], [x1 - hip, y + r, m], [x0 + hip, y + r, m], [0, ny, nz], [0, 0, x1 - x0, 0, x1 - x0 - hip, nl, hip, nl], one); R.quad([x1, y, z0], [x0, y, z0], [x0 + hip, y + r, m], [x1 - hip, y + r, m], [0, ny, -nz], [0, 0, x1 - x0, 0, x1 - x0 - hip, nl, hip, nl], one);
    R.quad([x1, y, z1], [x1, y, z0], [x1 - hip, y + r, m], [x1 - hip, y + r, m], [nz, ny, 0], [0, 0, z1 - z0, 0, (z1 - z0) / 2, nl, (z1 - z0) / 2, nl], one); R.quad([x0, y, z0], [x0, y, z1], [x0 + hip, y + r, m], [x0 + hip, y + r, m], [-nz, ny, 0], [0, 0, z1 - z0, 0, (z1 - z0) / 2, nl, (z1 - z0) / 2, nl], one);
    T.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], light); for (const s of ['s', 'n', 'e', 'w']) { const q = wallOf({ ...b, w: h.w + 2 * e, d: h.d + 2 * e }, s); q.f.box(T, 0, H - 0.16, q.len, H + 0.02, -0.04, 0.03, light, true); }
    solid(h.x, L.CURB + H / 2, h.z, h.w / 2, H / 2, h.d / 2); solid(h.x, y + r * 0.3, h.z, h.w / 2 - 1, r * 0.3, h.d / 4);
    const s = h.front === 's' ? 1 : -1; B.yard.quad([h.drive - 1.6, 0.175, h.z + (s > 0 ? 18 : -2)], [h.drive + 1.6, 0.175, h.z + (s > 0 ? 18 : -2)], [h.drive + 1.6, 0.175, h.z + (s > 0 ? 2 : -18)], [h.drive - 1.6, 0.175, h.z + (s > 0 ? 2 : -18)], [0, 1, 0], [0, 0, 3.2, 0, 3.2, 16, 0, 16], rgb(0xcfc9bd));
    const fz = h.z + s * 11.2; for (let x = h.x - 11.6; x < h.x + 8; x += 0.32) if (Math.abs(x - h.drive) > 2) frame([x, L.CURB, fz], [1, 0, 0], [0, 0, 1]).box(T, 0, 0, 0.09, 0.95, -0.015, 0.015, light, true);
  }

  // ---------- run ----------
  for (const b of L.buildings) building(b);
  for (const h of L.houses) house(h);
  for (const b of L.blocks) {
    const B = bags((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), W = b.x1 - b.x0, D = b.z1 - b.z0, y = L.CURB, quad = (bag, x0, z0, x1, z1, yy, col = [1, 1, 1]) => bag.quad([x0, yy, z1], [x1, yy, z1], [x1, yy, z0], [x0, yy, z0], [0, 1, 0], [x0, -z1, x1, -z1, x1, -z0, x0, -z0], col);
    quad(B.walk, b.x0 + 0.18, b.z0 + 0.18, b.x1 - 0.18, b.z1 - 0.18, y); const f = frame([b.x0, 0, b.z1], [1, 0, 0], [0, 0, 1]), curb = rgb(0xb5b1a8);
    f.box(B.trim, 0, 0, W, y, -0.18, 0, curb); f.box(B.trim, 0, 0, W, y, -D, -D + 0.18, curb, true); f.box(B.trim, 0, 0, 0.18, y, -D, 0, curb, true); f.box(B.trim, W - 0.18, 0, W, y, -D, 0, curb, true);
    if (b.yard) quad(B.yard, b.yard.x0, b.yard.z0, b.yard.x1, b.yard.z1, y + 0.02, rgb(0xd0ccc4));
    if (b.kind === 'park' || b.kind === 'plaza' || b.kind === 'suburb') quad(B.grass, b.inner.x0, b.inner.z0, b.inner.x1, b.inner.z1, y + 0.02);
    if (b.kind === 'park' || b.kind === 'plaza') { const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2; quad(B.brickwalk, mx - 2, b.inner.z0, mx + 2, b.inner.z1, y + 0.03); quad(B.brickwalk, b.inner.x0, mz - 2, b.inner.x1, mz + 2, y + 0.035); quad(B.brickwalk, mx - 10, mz - 10, mx + 10, mz + 10, y + 0.04);
      for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, r = [Math.cos(a + 0.13 + Math.PI / 2) , 0, -Math.sin(a + 0.13 + Math.PI / 2)]; const n = [Math.cos(a + 0.13), 0, -Math.sin(a + 0.13)]; frame([mx + n[0] * 4 - r[0] * 0.55, y, mz + n[2] * 4 - r[2] * 0.55], r, n).box(B.granite, 0, 0, 1.1, 0.55, -0.35, 0, rgb(0xd8d2c6), true); } frame([mx - 0.4, y, mz], [1, 0, 0], [0, 0, 1]).box(B.granite, 0, 0, 0.8, 1.5, -0.4, 0.4, rgb(0xd8d2c6), true); frame([mx - 1.1, y + 1.5, mz], [1, 0, 0], [0, 0, 1]).box(B.granite, 0, 0, 2.2, 0.16, -1.1, 1.1, rgb(0xd8d2c6), true); solid(mx, 0.45, mz, 3.8, 0.3, 3.8); }
    solid((b.x0 + b.x1) / 2, y / 2, (b.z0 + b.z1) / 2, W / 2, y / 2, D / 2);
  }
  // pavements on the outside of the outer streets, the promenade and the quay
  const X0 = L.AVENUES[0], X1 = L.AVENUES[4], Z0 = L.STREETS[0], Z1 = L.STREETS[3], out = (x0, z0, x1, z1, mat) => { const B = bags((x0 + x1) / 2, (z0 + z1) / 2); const n = Math.ceil((x1 - x0) / 150), s = (x1 - x0) / n; for (let k = 0; k < n; k++) { const a = x0 + k * s, e = a + s, Bk = bags((a + e) / 2, (z0 + z1) / 2); Bk[mat].quad([a, L.CURB, z1], [e, L.CURB, z1], [e, L.CURB, z0], [a, L.CURB, z0], [0, 1, 0], [a, -z1, e, -z1, e, -z0, a, -z0], [1, 1, 1]); } const f = frame([x0, 0, z1], [1, 0, 0], [0, 0, 1]), c = rgb(0xb5b1a8), W = x1 - x0, D = z1 - z0; f.box(B.trim, 0, -0.5, W, L.CURB - 0.012, -D + 0.02, 0, c, true); solid((x0 + x1) / 2, L.CURB - 0.5, (z0 + z1) / 2, W / 2, 0.5, D / 2); };
  out(X0 - L.ROAD - 5, Z0 - L.ROAD - 5, X1 + L.ROAD, Z0 - L.ROAD, 'walk'); out(X0 - L.ROAD - 5, Z0 - L.ROAD, X0 - L.ROAD, Z1 + L.ROAD, 'walk'); out(X0 - L.ROAD - 5, Z1 + L.ROAD, X1 + L.ROAD, L.BEACH, 'brickwalk'); out(X1 + L.ROAD, Z0 - L.ROAD - 5, L.QUAY, Z0 - L.ROAD, 'brickwalk'); out(X1 + L.ROAD, Z0 + L.ROAD, L.QUAY, L.BEACH, 'brickwalk'); islandThings({ bags, frame, rgb, solid, group, physics, out, rnd });
  { // the sea wall with openings, the pier, the docks
    const c = rgb(0xe6dccb); for (let x = X0 - 10; x < X1; x += 12) { if (Math.abs(x + 5) < 13) continue; const B = bags(x, L.BEACH); frame([x, L.CURB, L.BEACH - 0.2], [1, 0, 0], [0, 0, 1]).box(B.plaster, 0, 0, 9.4, 0.62, -0.4, 0, c, true); solid(x + 4.7, L.CURB + 0.31, L.BEACH - 0.4, 4.7, 0.31, 0.2); }
    const deck = (x0, z0, x1, z1, rail) => { const B = bags((x0 + x1) / 2, (z0 + z1) / 2), f = frame([x0, 0, z1], [1, 0, 0], [0, 0, 1]), W = x1 - x0, D = z1 - z0; B.wood.quad([x0, 0.1, z1], [x1, 0.1, z1], [x1, 0.1, z0], [x0, 0.1, z0], [0, 1, 0], D > W ? [z1, x0, z1, x1, z0, x1, z0, x0] : [x0, -z1, x1, -z1, x1, -z0, x0, -z0], [0.8, 0.8, 0.8]); f.box(B.trim, 0, -0.25, W, 0.09, -D, 0, rgb(0x5d4a38), true); solid((x0 + x1) / 2, -0.4, (z0 + z1) / 2, W / 2, 0.5, D / 2);
      for (let a = 1; a < Math.max(W, D); a += 6) for (const s of [0, 1]) { const p = D > W ? [s * W, -a] : [a, -s * D]; f.box(B.trim, p[0] - 0.15, -8, p[0] + 0.15, 0.09, p[1] - 0.15, p[1] + 0.15, rgb(0x4a3b2e), true); if (rail) f.box(B.trim, p[0] - 0.05, 0.1, p[0] + 0.05, 1.15, p[1] - 0.05, p[1] + 0.05, rgb(0xf1eee6), true); }
      if (rail) for (const s of [0, 1]) { f.box(B.trim, s * W - 0.04, 1.1, s * W + 0.04, 1.18, -D, 0, rgb(0xf1eee6), true); f.box(B.trim, s * W - 0.03, 0.6, s * W + 0.03, 0.65, -D, 0, rgb(0xf1eee6), true); solid(x0 + s * W, 0.65, (z0 + z1) / 2, 0.05, 0.55, D / 2); } };
    deck(-L.PIER.w / 2, L.BEACH, L.PIER.w / 2, L.PIER.end, true); for (const d of L.DOCKS) deck(d.x0, d.z - d.w / 2, d.x1, d.z + d.w / 2, false);
    const hx = L.HELIPAD.x, hz = L.HELIPAD.z, B = bags(hx, hz); const f = frame([L.QUAY, 0, hz + 13], [1, 0, 0], [0, 0, 1]); f.box(B.concrete, 0, -8, 30, 0.1, -26, 0, rgb(0xc4c4c0), true); solid(hx - 1, -4, hz, 15, 4.1, 13);
    for (let k = 0; k < 40; k++) { const a = k / 40 * 6.2832, c2 = Math.cos(a), s2 = Math.sin(a), n = 0.17; B.trim.quad([hx + c2 * 8, 0.115, hz + s2 * 8], [hx + Math.cos(a - n) * 8, 0.115, hz + Math.sin(a - n) * 8], [hx + Math.cos(a - n) * 8.4, 0.115, hz + Math.sin(a - n) * 8.4], [hx + c2 * 8.4, 0.115, hz + s2 * 8.4], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], rgb(0xf3d020)); }
    for (const [x0, z0, x1, z1] of [[-2, -2.6, -1.4, 2.6], [1.4, -2.6, 2, 2.6], [-1.4, -0.3, 1.4, 0.3]]) B.trim.quad([hx + x0, 0.116, hz + z1], [hx + x1, 0.116, hz + z1], [hx + x1, 0.116, hz + z0], [hx + x0, 0.116, hz + z0], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], rgb(0xffffff));
  }
  for (const c of chunks.values()) for (const [n, bag] of Object.entries(c)) { if (!bag.p.length) continue; const m = bag.mesh(M[n], !['window', 'glass', 'glow', 'yard', 'grass', 'walk', 'brickwalk'].includes(n)); if (n === 'glass') m.renderOrder = 3; m.name = n; group.add(m); }
  const fine = group.children.filter((m) => ['trim', 'metal', 'glass', 'wood', 'granite'].includes(m.name)), look = (cam, reach) => { for (const m of fine) { const s = m.geometry.boundingSphere, d = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) - s.radius; m.visible = d < (m.name === 'glass' ? 150 : reach) || (m.name === 'trim' && s.radius > 170); } };
  signBoards(group, signs);
  lightMaps(signs);
  return { group, materials: M, signs, look };
}

// Windows: behind the glass is a room that is only calculated, not built (interior mapping).
function windowMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0, color: 0x050607, vertexColors: true, envMapIntensity: 1.25 });
  return lit(m, { key: 'win', inside: false, wet: false, vhead: 'attribute vec4 aWin; varying vec4 vWin; flat varying vec3 vOut; flat varying float vH;', vertex: 'vWin = aWin; vOut = normal; vH = color.r * 5.0;', head: `varying vec4 vWin; flat varying vec3 vOut; flat varying float vH; float hs(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      vec3 shelf(vec2 u, float id) { // shelves with rows of things in groups of one colour
        float row = floor(u.y / 0.44), y = fract(u.y / 0.44) * 0.44, w = 0.07 + 0.10 * hs(vec2(row, id)), n = floor(u.x / w), x = fract(u.x / w), g = floor(n / 6.0), k = hs(vec2(g + row * 7.0, id)), h = 0.14 + 0.22 * hs(vec2(g, row + id * 2.0)) - 0.03 * hs(vec2(n, row));
        vec3 back = vec3(0.17, 0.14, 0.12), c = 0.5 + 0.5 * cos(6.283 * (k + vec3(0.0, 0.33, 0.6))); c = mix(vec3(dot(c, vec3(0.33))), c, 0.45) * mix(0.35, 0.95, hs(vec2(g * 3.0, row + id))); float item = step(0.07, x) * step(x, 0.93) * step(y, h) * step(0.12, hs(vec2(n + 31.0, row + id))), side = 0.72 + 0.28 * sin(x * 3.14), label = step(abs(y - h * 0.45), h * 0.16); c = mix(c, vec3(0.85, 0.82, 0.74), label * 0.7);
        vec3 s = mix(back, c * side, item); s = mix(s, vec3(0.62, 0.55, 0.46), step(0.415, y)); if (u.y > 2.2) s = vec3(0.60, 0.55, 0.48); return s; }`, color: 'diffuseColor.rgb = vec3(0.012, 0.014, 0.015);',
    glow: /* glsl */ `{
      vec3 d = normalize(vWorld - cameraPosition), right = vec3(vOut.z, 0.0, -vOut.x); vec3 r = vec3(dot(d, right), d.y, max(-dot(d, vOut), 0.02));
      float id = floor(vWin.w), shop = step(99.5, id), W = vWin.z, H = vH, D = 4.6 + shop * 1.5; vec3 p = vec3(vWin.x, vWin.y, 0.0);
      r.x = abs(r.x) < 1e-3 ? 1e-3 : r.x; r.y = abs(r.y) < 1e-3 ? 1e-3 : r.y; float tx = ((r.x > 0.0 ? W : 0.0) - p.x) / r.x, ty = ((r.y > 0.0 ? H - 0.3 : 0.0) - p.y) / r.y, tz = D / r.z, t = min(min(tx, ty), tz); vec3 q = p + r * t;
      float a = h21(vec2(id, 3.1)), b = h21(vec2(id, 7.7)), c = h21(vec2(id, 12.9));
      vec3 wall = mix(mix(vec3(0.75, 0.68, 0.58), vec3(0.62, 0.70, 0.72), a), vec3(0.78, 0.55, 0.42), step(0.8, b)), see;
      if (t == tz) { see = wall; vec2 k = vec2(q.x / W, q.y / H);
        if (shop > 0.5) { see = shelf(vec2(k.x * W, q.y), id); }
        else { if (abs(k.x - 0.3 - 0.4 * a) < 0.13 && abs(k.y - 0.52) < 0.12) see = vec3(h21(vec2(id, 1.0)), h21(vec2(id, 2.0)), 0.4) * 0.7; if (q.y < 0.85 && abs(k.x - 0.6 + 0.2 * b) < 0.3) see = vec3(0.24, 0.16, 0.11) * (0.6 + b); if (abs(k.x - 0.88) < 0.09 && q.y < 2.0) see = vec3(0.33, 0.22, 0.14); }
        see *= 0.75; }
      else if (t == tx) { see = wall * 0.62; if (shop > 0.5 && q.y < 2.0) { see = shelf(vec2(q.z, q.y), id + 7.0) * 0.72; } } else if (r.y > 0.0) see = vec3(0.86) * (0.9 + 1.4 * smoothstep(0.35, 0.3, length(vec2(q.x - W * 0.5, (q.z - D * 0.45))))); else see = mix(vec3(0.34, 0.24, 0.16), vec3(0.42), a) * (0.7 + 0.3 * step(0.5, fract(q.x * 4.0)));
      see *= 1.0 - 0.45 * q.z / D;
      float cur = smoothstep(0.02, 0.0, abs(vWin.x / W - 0.5) - 0.5 + 0.27 + 0.17 * c - 0.18 * step(0.75, b)); float curtain = (1.0 - cur) * (1.0 - shop) * step(0.25, a);
      vec3 cloth = mix(vec3(0.80, 0.76, 0.68), vec3(0.55, 0.40, 0.38), b) * (0.65 + 0.35 * sin(vWin.x * 48.0)); see = mix(see, cloth, curtain);
      float evening = smoothstep(0.25, 0.9, uNight), on = max(shop * 0.92, step(0.56, h21(vec2(id, 21.0)) + 0.05)) * evening; vec3 bulb = mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.93, 1.0), step(0.72, c)) * (0.45 + 0.75 * c + shop * 0.6);
      float fres = 1.0 - 0.7 * pow(1.0 - clamp(r.z, 0.0, 1.0), 3.0);
      totalEmissiveRadiance += see * (bulb * on + uDayRoom * vec3(0.20, 0.22, 0.24)) * fres; }` });
}

// All signs share one picture with every name in it, drawn like glass tubes.
function signBoards(group, signs) {
  const keys = [...new Set(signs.map((s) => s.text + '|' + Math.round(s.hue * 12)))], rows = Math.ceil(keys.length / 2), cw = 1024, ch = Math.floor(4096 / Math.max(rows, 24)), cv = document.createElement('canvas'); cv.width = 2048; cv.height = 4096; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 4096); g.textAlign = 'center'; g.textBaseline = 'middle';
  const cell = new Map(); const fonts = ['700 italic Xpx Georgia, serif', '800 Xpx "Trebuchet MS", sans-serif', '700 Xpx "Courier New", monospace', '900 Xpx Impact, "Arial Black", sans-serif', '700 italic Xpx "Segoe Script", "Brush Script MT", cursive'];
  keys.forEach((k, i) => { const [text, h] = k.split('|'), x = (i % 2) * cw, y = Math.floor(i / 2) * ch, hue = (+h) * 30; let px = ch * 0.62; const font = fonts[(text.length * 3 + +h) % fonts.length]; g.font = font.replace('X', px); const w = g.measureText(text).width; if (w > cw * 0.92) { px *= cw * 0.92 / w; g.font = font.replace('X', px); } const tw = Math.min(w, cw * 0.92);
    g.lineJoin = 'round'; for (const [lw, a, l] of [[ch * 0.20, 0.10, 50], [ch * 0.11, 0.25, 50], [ch * 0.05, 1, 55], [ch * 0.018, 1, 88]]) { g.strokeStyle = `hsl(${hue} 100% ${l}% / ${a})`; g.lineWidth = lw; g.strokeText(text, x + cw / 2, y + ch / 2); } cell.set(k, { x, y, tw }); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const p = [], u = [], n = [], ix = [];
  for (const s of signs) { const c = cell.get(s.text + '|' + Math.round(s.hue * 12)), pad = 24, a0 = (c.x + cw / 2 - c.tw / 2 - pad) / 2048, a1 = (c.x + cw / 2 + c.tw / 2 + pad) / 2048, v1 = 1 - c.y / 4096, v0 = 1 - (c.y + ch) / 4096, k = p.length / 3; s.lift = 1;
    let w = s.w / 2, h = s.h / 2; const want = (c.tw + 2 * pad) / ch; if (s.up) { h = Math.min(h, w * want); w = h / want; } else w = Math.min(w, h * want);
    for (const [x, y] of [[-w, -h], [w, -h], [w, h], [-w, h]]) { p.push(...s.f.P(s.x + x, s.y + y, s.z)); n.push(...s.f.n); } u.push(...(s.up ? [a1, v0, a1, v1, a0, v1, a0, v0] : [a0, v0, a1, v0, a1, v1, a0, v1])); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); geo.setIndex(ix);
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.4, emissive: 0xffffff, emissiveMap: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); m.onBeforeCompile = (s) => { s.uniforms.uNight = shared.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.9 + 3.2 * uNight;').replace('#include <opaque_fragment>', 'outgoingLight = totalEmissiveRadiance; diffuseColor.a = 1.0;\n#include <opaque_fragment>'); }; group.add(new THREE.Mesh(geo, m));
}

// Two maps of the city from above: the coloured light of lamps, signs and shop windows at night,
// and per place: inside a room (red) and how much sky is open (green).
function lightMaps(signs) {
  const N = 2048, K = 1024, sx = N / AREA.w, s = K / AREA.h, night = new Float32Array(N * K * 4), px = (x) => (x - AREA.x) * sx, pz = (z) => (z - AREA.z) * s;
  const splat = (x, z, h, reach, c, k, dx = 0, dz = 0) => { const X = px(x), Z = pz(z), R = reach * sx + 1; for (let j = Math.max(0, Math.floor(Z - R)); j <= Math.min(K - 1, Z + R); j++) for (let i = Math.max(0, Math.floor(X - R)); i <= Math.min(N - 1, X + R); i++) { const ex = (i + 0.5 - X) / sx, ez = (j + 0.5 - Z) / s, d2 = ex * ex + ez * ez; if (d2 > reach * reach) continue; let w = k * (h * h / (h * h + d2)) ** 1.5 * (1 - d2 / (reach * reach)); if (dx || dz) w *= Math.max(0, Math.min(1, (ex * dx + ez * dz) * 0.8 + 0.6)); const o = (j * N + i) * 4; night[o] += c[0] * w; night[o + 1] += c[1] * w; night[o + 2] += c[2] * w; } };
  for (const l of L.lamps) splat(l.x + l.nx * 1.9, l.z + l.nz * 1.9, 6.4, 24, [1.0, 0.70, 0.40], 3.3);
  for (const g of signs) { const p = g.f.P(g.x, 0, 1.2), c = new THREE.Color().setHSL(Math.round(g.hue * 12) / 12, 1, 0.5); splat(p[0], p[2], 3.2, 17, [c.r, c.g, c.b], g.up ? 1.7 : 1.1, g.f.n[0], g.f.n[2]); }
  for (const b of L.buildings) if (b.style !== 'works') { const n = SIDES[b.front][1], r = SIDES[b.front][0]; for (let k = -b.w / 2 + 2.3; k < b.w / 2; k += 4.6) splat(b.x + r[0] * k + n[0] * (b.w / 2 + 0.8) * Math.abs(n[0]), b.z + n[2] * (b.d / 2 + 0.8), 2.4, 9, [1, 0.80, 0.55], b.style === 'glass' || b.style === 'concrete' ? 0.65 : 0.95, n[0], n[2]); }
  for (const h of L.houses) splat(h.x, h.z + (h.front === 's' ? 1 : -1) * (h.d / 2 + 1), 2.2, 9, [1, 0.75, 0.45], 0.8);
  for (let k = 0; k < 12; k++) splat(0, 130 + k * 9, 3, 12, [1, 0.8, 0.5], 1.4); for (const d of L.DOCKS) splat(L.QUAY + 20, d.z, 3, 24, [0.8, 0.9, 1], 0.8); splat(L.HELIPAD.x, L.HELIPAD.z, 5, 26, [0.85, 0.95, 1], 1.6); for (let x = 660; x < 930; x += 38) splat(x, -212, 9, 40, [0.95, 0.95, 1], 3.2); for (const v of L.villas) splat(v.x, v.z + 7, 2.6, 15, [1, 0.8, 0.52], 1.4);
  const half = new Uint16Array(night.length); for (let i = 0; i < night.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(night[i], 60)); const a = new THREE.DataTexture(half, N, K, THREE.RGBAFormat, THREE.HalfFloatType);
  const solid = new Float32Array(N * K), room = new Uint8Array(N * K); const fill = (arr, x0, z0, x1, z1, v) => { for (let j = Math.max(0, Math.round(pz(z0))); j < Math.min(K, Math.round(pz(z1))); j++) for (let i = Math.max(0, Math.round(px(x0))); i < Math.min(N, Math.round(px(x1))); i++) arr[j * N + i] = v; };
  for (const b of [...L.buildings, ...L.houses.map((h) => ({ ...h, floors: 1.5, floorH: 3 }))]) fill(solid, b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, Math.min(1, b.floors * b.floorH / 26)); for (const b of L.SHOPS) fill(room, b.inside.x0, b.inside.z0, b.inside.x1, b.inside.z1 - 0.3, 255);
  let q = solid; for (const R of [7, 13, 20]) for (const dir of [0, 1]) { const o = new Float32Array(N * K), len = dir ? K : N, rows = dir ? N : K; for (let j = 0; j < rows; j++) { let sum = 0; const at = (i) => { const c = Math.min(len - 1, Math.max(0, i)); return q[dir ? c * N + j : j * N + c]; }; for (let i = -R; i <= R; i++) sum += at(i); for (let i = 0; i < len; i++) { o[dir ? i * N + j : j * N + i] = sum / (2 * R + 1); sum += at(i + R + 1) - at(i - R); } } q = o; }
  const out = new Uint8Array(N * K * 4); for (let i = 0; i < N * K; i++) { out[i * 4] = room[i]; out[i * 4 + 1] = Math.round(255 * Math.max(0.28, 1 - q[i] * 1.15)); out[i * 4 + 3] = 255; } const b = new THREE.DataTexture(out, N, K);
  for (const t of [a, b]) { t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; } shared.tNight.value = a; shared.tPlace.value = b;
}
