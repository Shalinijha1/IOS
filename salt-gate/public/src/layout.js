// The plan of the city, only numbers: streets, blocks, buildings, lanes, pavements, places.
// x = east, z = south (the ocean), y = up, metres. No drawing here, so tests can use it too.
export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const AVENUES = [-240, -120, 0, 120, 240, 600, 720, 840, 960]; // run north-south; the last four are on Pelican Key, the island in the east
export const STREETS = [-165, -75, 15, 105]; // run east-west
export const AVENUE_NAMES = ['Heron Avenue', 'Calder Avenue', 'Palma Avenue', 'Ostrel Avenue', 'Quay Road', 'Gull Avenue', 'Cassia Avenue', 'Mirador Avenue', 'Pelican Road'];
export const STREET_NAMES = ['Summit Street', 'Fennick Street', 'Tamarin Street', 'Shore Drive'], ISLE_NAMES = ['Airport Road', 'Orchid Street', 'Villa Drive'];
export const ROAD = 7, LANE = 2.25, PARK = 5.75, WALK = 4.6, CURB = 0.15, WALKWAY = ROAD + 2.5;
export const SEA = -1.3;
export const EDGE = { west: -330, east: 1230, north: -178, south: 420, far: -440 }; // far = north on the water and the island
const rnd = random(20261);
const pick = (a) => a[Math.floor(rnd() * a.length)];

// ---------- the ground ----------
const mix = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
export const BEACH = 124, QUAY = 256;
// ---------- Pelican Key: the island ----------
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const ISLE = { x0: 588, x1: 972, z0: -177, z1: 27, grid: { x: 548, z: -421, step: 4, nx: 168, nz: 134 } }; // the paved part; the grid of the terrain
export const HILL = { x: 1085, z: -78, r: 112, h: 31 }, RUNWAY = { x0: 610, x1: 1150, z: -345, w: 34 }, APRON = { x0: 640, x1: 940, z0: -300, z1: -206 };
export function isleHeight(x, z) {
  if (x > ISLE.x0 && x < ISLE.x1 && z > ISLE.z0 && z < ISLE.z1) return 0;
  const wob = Math.sin(x * 0.031) * 5 + Math.sin(z * 0.043 + x * 0.012) * 4 + Math.sin(x * 0.11 + z * 0.07) * 1.2, cx = 884, cz = -165, hx = 318, hz = 252, R = 70;
  const qx = Math.abs(x - cx) - hx + R, qz = Math.abs(z - cz) - hz + R, d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - R + wob * smooth(0, 30, Math.min(x, 1e9) - 600 > 0 ? 30 : 0); // below 0 = land
  let y = d < -26 ? 0.1 : d < 6 ? mix(0.1, -1.7, ((d + 26) / 32) ** 1.25) : mix(-1.7, -7, (d - 6) / 34);
  const h = Math.hypot(x - HILL.x, (z - HILL.z) * 1.05) / HILL.r; if (h < 1) { const k = smooth(1, 0.12, h); y += HILL.h * k * (1 + 0.10 * Math.sin(x * 0.07) * Math.sin(z * 0.06) * smooth(0.1, 0.4, h)); }
  const wet = smooth(990, 1030, x) * smooth(22, 44, z) * smooth(8, -14, d); if (wet > 0) y = mix(y, SEA + 0.12 + 0.42 * Math.sin(x * 0.16 + Math.sin(z * 0.11) * 1.7) * Math.sin(z * 0.19 + Math.sin(x * 0.07) * 2.1), wet);
  return y;
}
// The Solenne Bridge joins Summit Street with the island. Boats pass under its middle.
export const BRIDGE = { x0: 256, x1: 588, z: STREETS[0], half: ROAD + WALK, top: 11, towers: [350, 494] };
export const bridgeY = (x) => (x <= BRIDGE.x0 || x >= BRIDGE.x1 ? 0 : BRIDGE.top * Math.sin(Math.PI * (x - BRIDGE.x0) / (BRIDGE.x1 - BRIDGE.x0)) ** 2);
export const onBridge = (x, z) => x > BRIDGE.x0 && x < BRIDGE.x1 && Math.abs(z - BRIDGE.z) < BRIDGE.half + 0.4;
export const roadY = (x, z) => (onBridge(x, z) ? bridgeY(x) : 0);
export const standY = (x, z) => { const g = groundHeight(x, z); return x > 545 ? (x > ISLE.x0 && x < ISLE.x1 && z > ISLE.z0 && z < ISLE.z1 ? CURB : g) : x < -253 ? 0.1 : z < BEACH ? g + CURB : g; }; // the top of the pavement or the bare ground
export const softGround = (x, z) => x > 545 && !(x > ISLE.x0 && x < ISLE.x1 && z > ISLE.z0 && z < ISLE.z1) && !(Math.abs(z - RUNWAY.z) < 18 && x > 600 && x < 1160) && !(x > 636 && x < 944 && z > -330 && z < -200); // grass and sand on the island
export const surface = (x, z) => (onBridge(x, z) ? bridgeY(x) : groundHeight(x, z)); // where you stand; groundHeight is the bed of the sea under the bridge

export function groundHeight(x, z) {
  if (x > 545) return isleHeight(x, z);
  if (x > QUAY && z < 150) return onPier(x, z) ? 0.1 : -7;
  if (z > BEACH) {
    if (Math.abs(x - PIER.x) < PIER.w / 2 && z < PIER.end) return 0.1;
    const s = z - BEACH, dune = Math.sin(x * 0.05) * 0.18 + Math.sin(x * 0.13 + z * 0.11) * 0.08;
    let y = s < 46 ? mix(0.05, -1.0, (s / 46) ** 1.3) + dune * Math.min(1, s / 12) * Math.max(0, 1 - s / 46) : mix(-1.0, -8, (s - 46) / 80);
    if (x > 205) y = mix(y, -8, (x - 205) / 45);
    return y;
  }
  return 0;
}
export const PIER = { x: 0, w: 9, end: 232 };
export const DOCKS = [-140, -100, -60, -20, 20, 60].map((z) => ({ z, x0: QUAY, x1: QUAY + 46, w: 3 }));
export const onPier = (x, z) => DOCKS.some((d) => Math.abs(z - d.z) < d.w / 2 && x < d.x1) || (Math.abs(z - 98) < 13 && x < QUAY + 30); // the last one is the helicopter deck
export const HELIPAD = { x: QUAY + 16, z: 98 };

// ---------- blocks and buildings ----------
export const PASTEL = [0xf0c9b4, 0xf4e3c1, 0xbfe0d8, 0xf2b8b5, 0xcfe3ee, 0xf7f0e2, 0xe9d3e6, 0xf3d79c, 0xd6e6c8];
const EARTH = [0xb9a58c, 0x9c8a78, 0xc9b8a0, 0xa7a39a, 0x8f7d6a, 0xd2c6b2];
const BUSINESS = ['Orisol', 'Velmare', 'Zefira', 'Lunetta', 'Casa Lumen', 'The Marlow', 'Hotel Sabine', 'Miravel', 'Coralline', 'Bar Tessuto', 'Neon Koi', 'Club Parallax', 'Okono Noodles', 'Saltine Diner', 'Blue Heron Bank', 'Vinyl & Vice', 'Ferro Gym', 'Tidewater Books', 'Dentica', 'Pawn Lagoon', 'Lavanda Dry Clean', 'Kestrel Coffee', 'Ropa Vieja Grill', 'Arcadia Arcade', 'Mango Riot', 'Petal & Stem'];
let nameAt = 0; const nextName = () => BUSINESS[nameAt++ % BUSINESS.length];

export const blocks = [], buildings = [], houses = [], greens = [];
// b: x, z = middle; w along x, d along z; front = side that faces the street: 's','n','e','w'
function building(o) { buildings.push({ id: buildings.length, floorH: 3.4, tint: 0xffffff, neon: null, ...o }); return buildings[buildings.length - 1]; }
function row(x0, x1, z, d, front, make) { // buildings side by side
  let x = x0;
  while (x1 - x > 9) { let w = 17 + rnd() * 11; if (x1 - x - w < 13) w = x1 - x; make(x + w / 2, z, w - 0.02, d, front); x += w; }
}
const deco = (x, z, w, d, front) => building({ x, z, w, d, front, style: 'deco', floors: 3 + Math.floor(rnd() * 5), tint: pick(PASTEL), neon: nextName(), hue: rnd() });
const flats = (x, z, w, d, front) => building({ x, z, w, d, front, style: pick(['brick', 'brick', 'flats', 'deco']), floors: 3 + Math.floor(rnd() * 4), tint: pick(rnd() < 0.5 ? PASTEL : EARTH), neon: rnd() < 0.6 ? nextName() : null, hue: rnd() });
const tower = (x, z, w, d, front, floors) => building({ x, z, w, d, front, style: pick(['glass', 'glass', 'concrete']), floors, floorH: 3.7, tint: pick([0xdfe6ea, 0xc9d3da, 0xe8dfd2, 0xb8c4c4]), neon: null, hue: rnd() });
export const SHOPS = [];
function shop(o) { const b = building({ style: 'deco', floors: 3, tint: pick(PASTEL), room: true, ...o }); SHOPS.push(b); return b; }

for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
  const x0 = AVENUES[i] + ROAD, x1 = AVENUES[i + 1] - ROAD, z0 = STREETS[j] + ROAD, z1 = STREETS[j + 1] - ROAD;
  const b = { i, j, x0, x1, z0, z1, kind: 'city' }; blocks.push(b);
  const a = { x0: x0 + WALK, x1: x1 - WALK, z0: z0 + WALK, z1: z1 - WALK }; b.inner = a;
  if (j === 2) { // along the beach
    const D = 25, zs = a.z1 - D / 2, zn = a.z0 + 11;
    if (i === 1) {
      shop({ x: a.x0 + 9, z: zs, w: 18, d: D, front: 's', kind: 'home', neon: 'Casa Lumen', tint: 0xbfe0d8, hue: 0.5, floors: 4 });
      row(a.x0 + 18, a.x1 - 20, zs, D, 's', deco);
      shop({ x: a.x1 - 10, z: zs, w: 20, d: D, front: 's', kind: 'clothes', neon: 'Halden & Vey', tint: 0xf4e3c1, hue: 0.9, floors: 3 });
    } else if (i === 2) {
      shop({ x: a.x0 + 10, z: zs, w: 20, d: D, front: 's', kind: 'food', neon: 'Pico Mart', tint: 0xf0c9b4, hue: 0.33, floors: 3 });
      row(a.x0 + 20, a.x1, zs, D, 's', deco);
    } else row(a.x0, a.x1, zs, D, 's', deco);
    row(a.x0, a.x1, zn, 22, 'n', flats);
    b.yard = { x0: a.x0, x1: a.x1, z0: a.z0 + 22, z1: a.z1 - D };
  } else if (i === 2 && j === 1) { b.kind = 'park'; greens.push({ ...a, kind: 'park' }); }
  else if (i === 0) { // houses with gardens
    b.kind = 'suburb'; greens.push({ ...a, kind: 'garden' });
    for (let k = 0; k < 4; k++) for (const s of [0, 1]) { const w = (a.x1 - a.x0) / 4, x = a.x0 + w * (k + 0.5), z = s ? a.z1 - 14 : a.z0 + 14; houses.push({ x, z, w: 13 + rnd() * 2.5, d: 9.5 + rnd() * 1.5, front: s ? 's' : 'n', tint: pick(PASTEL), floors: rnd() < 0.35 ? 2 : 1, drive: x + w * 0.36 }); }
  } else if (i === 3) { // workshops and warehouses
    b.kind = 'works';
    if (j === 1) { shop({ x: a.x0 + 13, z: a.z1 - 11, w: 26, d: 22, front: 's', kind: 'garage', neon: 'Torque & Tide', tint: 0xa7a39a, style: 'works', floors: 1, floorH: 6, hue: 0.08 }); building({ x: a.x0 + 62, z: a.z1 - 13, w: 66, d: 26, front: 's', style: 'works', floors: 1, floorH: 9, tint: 0x9fb0b5 }); building({ x: a.x0 + 24, z: a.z0 + 12, w: 48, d: 24, front: 'n', style: 'works', floors: 1, floorH: 8, tint: 0xb9a58c }); building({ x: a.x0 + 74, z: a.z0 + 12, w: 44, d: 24, front: 'n', style: 'brick', floors: 3, tint: 0x9c6a55, neon: 'Dockside Cold Store', hue: 0.6 }); }
    else { building({ x: a.x0 + 24, z: a.z1 - 14, w: 48, d: 28, front: 's', style: 'works', floors: 1, floorH: 9, tint: 0x8d9aa0 }); building({ x: a.x0 + 74, z: a.z1 - 14, w: 43, d: 28, front: 's', style: 'brick', floors: 4, tint: 0xa06a50, hue: 0.7, neon: 'Kiln Lofts' }); tower(a.x0 + 20, a.z0 + 13, 36, 26, 'n', 14); building({ x: a.x0 + 71, z: a.z0 + 13, w: 49, d: 26, front: 'n', style: 'concrete', floors: 6, tint: 0xc9c2b6 }); }
    b.yard = { x0: a.x0, x1: a.x1, z0: a.z0 + 27, z1: a.z1 - 29 };
  } else { // downtown
    b.kind = 'downtown';
    const T = j === 0 ? [[26, 24, 15, 13, 30], [26, 78, 15, 13, 19], [26, 24, 52, 13, 14], [30, 76, 50, 15, 24]] : [[26, 20, 14, 12, 9], [34, 70, 14, 12, 12], [40, 24, 54, 12, 7], [36, 74, 54, 12, 11]];
    T.forEach(([w, x, z, h, f], k) => tower(a.x0 + x, a.z0 + z + 0.5, w + (k % 2) * 6, h * 2, z < 30 ? 'n' : 's', f + Math.floor(rnd() * 3)));
    b.yard = { x0: a.x0, x1: a.x1, z0: a.z0 + 30, z1: a.z1 - 28 };
  }
}
// The row behind the northernmost street.
row(AVENUES[0] + 12, AVENUES[4] - 12, STREETS[0] - ROAD - WALK - 13, 26, 's', (x, z, w, d, f) => tower(x, z, w - 0.6, d, f, 8 + Math.floor(rnd() * 18)));

// ---------- places you can use ----------
const door = (b) => ({ x: b.x, z: b.z + (b.front === 's' ? b.d / 2 : -b.d / 2) });
export const PLACES = [
  ...SHOPS.map((b) => ({ id: b.kind, kind: b.kind, name: b.neon, x: b.x, z: door(b).z, b })),
  { id: 'cafe', kind: 'cafe', name: 'Kestrel Coffee cart', x: 60, z: -12.5 },
  { id: 'pier', kind: 'spot', name: 'Lumen Pier', x: 0, z: 222 }, { id: 'heli', kind: 'spot', name: 'Harbour helipad', x: HELIPAD.x, z: HELIPAD.z }, { id: 'marina', kind: 'spot', name: 'Quay Road marina', x: QUAY + 3, z: -20 },
];
export const place = (id) => PLACES.find((p) => p.id === id);

// ---------- lanes for traffic (driving on the right) ----------
// node = crossing (i, j). A lane goes from one crossing to the next.
export const lanes = [], crossings = [];
const laneAt = new Map(), IN = 12.5; // metres from the middle of the crossing where a lane ends
for (let i = 0; i < 9; i++) for (let j = 0; j < (i < 5 ? 4 : 3); j++) crossings.push({ id: crossings.length, i, j, x: AVENUES[i], z: STREETS[j], offset: ((i * 7 + j * 5) % 4) * 6 });
export const crossing = (i, j) => (i < 0 || j < 0 || i > 8 || j > (i < 5 ? 3 : 2) ? null : crossings[i < 5 ? i * 4 + j : 20 + (i - 5) * 3 + j]);
// the next crossing in one direction; between city and island there is only the bridge
export const beside = (c, dx, dz) => (dx && Math.min(c.i, c.i + dx) === 4 && c.j !== 0 ? null : crossing(c.i + dx, c.j + dz));
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // north, east, south, west
for (const c of crossings) DIRS.forEach(([dx, dz], dir) => {
  const to = beside(c, dx, dz); if (!to) return;
  const sx = -dz * LANE, sz = dx * LANE; // to the right of the way you drive
  const l = { id: lanes.length, dir, from: c, to, a: { x: c.x + dx * IN + sx, z: c.z + dz * IN + sz }, b: { x: to.x - dx * IN + sx, z: to.z - dz * IN + sz }, dx, dz };
  l.length = Math.hypot(l.b.x - l.a.x, l.b.z - l.a.z); lanes.push(l); laneAt.set(c.id * 4 + dir, l);
});
export const laneFrom = (c, dir) => laneAt.get(c.id * 4 + dir);
// The ways on from the end of a lane: straight on, right, left.
export function nextLanes(l) { return [0, 1, 3].map((t) => ({ lane: laneFrom(l.to, (l.dir + t) % 4), turn: t })).filter((x) => x.lane); }
export function turnPoint(l, n, t) { // a curve over the crossing
  const p = l.b, q = n.a; if (l.dir === n.dir) return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, h: Math.atan2(l.dx, l.dz) };
  const cx = l.dx ? q.x : p.x, cz = l.dx ? p.z : q.z, u = 1 - t, x = u * u * p.x + 2 * u * t * cx + t * t * q.x, z = u * u * p.z + 2 * u * t * cz + t * t * q.z;
  return { x, z, h: Math.atan2(2 * u * (cx - p.x) + 2 * t * (q.x - cx), 2 * u * (cz - p.z) + 2 * t * (q.z - cz)) };
}
export const turnLength = (l, n) => { const d = Math.abs(l.b.x - n.a.x) + Math.abs(l.b.z - n.a.z); return l.dir === n.dir ? d : d * 0.81; };
// Traffic lights: 24 seconds. 0 = green, 1 = yellow, 2 = red. ns = for cars that drive north or south.
export function lightFor(c, ns, time) { const t = (time + c.offset) % 24; const s = ns ? t : (t + 12) % 24; return s < 8.5 ? 0 : s < 10.5 ? 1 : 2; }

// Shortest way by road, as a list of crossings.
export function route(from, to) {
  const near = (p) => crossings.reduce((b, c) => { const d = Math.hypot(c.x - p.x, c.z - p.z); return d < b.d ? { c, d } : b; }, { d: 1e9 }).c;
  // The start and the end are points on the nearest road.
  const snap = (p) => { let best = null; const cl = (v, a, b) => Math.min(b, Math.max(a, v));
    AVENUES.forEach((x, i) => { const last = i < 5 ? 3 : 2, z = cl(p.z, STREETS[0], STREETS[last]), d = Math.hypot(p.x - x, p.z - z); if (!best || d < best.d) { let j = 0; while (j < last - 1 && z > STREETS[j + 1]) j++; best = { d, x, z, ends: [crossing(i, j), crossing(i, j + 1)] }; } });
    for (const [from, to] of [[0, 4], [5, 8], [4, 5]]) STREETS.forEach((z, j) => { if ((from && j > 2) || (from === 4 && j)) return; const x = cl(p.x, AVENUES[from], AVENUES[to]), d = Math.hypot(p.x - x, p.z - z); if (d < best.d) { let i = from; while (i < to - 1 && x > AVENUES[i + 1]) i++; best = { d, x, z, ends: [crossing(i, j), crossing(i + 1, j)] }; } });
    return best; };
  const s = snap(from), e = snap(to), D = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
  if (s.ends[0] === e.ends[0] && s.ends[1] === e.ends[1]) return [s, e].map(({ x, z }) => ({ x, z }));
  const dist = new Map(), prev = new Map(), open = new Set(); for (const c of s.ends) { dist.set(c, D(s, c)); open.add(c); }
  while (open.size) { let c = null; for (const o of open) if (!c || dist.get(o) < dist.get(c)) c = o; open.delete(c);
    for (const [dx, dz] of DIRS) { const n = beside(c, dx, dz); if (!n) continue; const d = dist.get(c) + D(c, n); if (d < (dist.get(n) ?? 1e9)) { dist.set(n, d); prev.set(n, c); open.add(n); } } }
  let c = e.ends.reduce((a, b) => (dist.get(a) + D(a, e) <= dist.get(b) + D(b, e) ? a : b)); const out = [{ x: e.x, z: e.z }];
  while (c) { out.unshift({ x: c.x, z: c.z, c }); c = prev.get(c); } out.unshift({ x: s.x, z: s.z }); return out;
}

// ---------- pavements for people ----------
export const walkNodes = [], walkLinks = [];
const wn = new Map();
for (const c of crossings) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const n = { id: walkNodes.length, x: c.x + sx * WALKWAY, z: c.z + sz * WALKWAY, c, sx, sz, links: [] }; walkNodes.push(n); wn.set([c.id, sx, sz].join(), n); }
const link = (a, b, cross = null) => { const l = { a, b, cross, length: Math.hypot(a.x - b.x, a.z - b.z) }; walkLinks.push(l); a.links.push(l); b.links.push(l); };
for (const c of crossings) {
  const at = (cc, sx, sz) => wn.get([cc.id, sx, sz].join());
  for (const s of [-1, 1]) { link(at(c, -1, s), at(c, 1, s), { c, ns: true }); link(at(c, s, -1), at(c, s, 1), { c, ns: false }); } // ns: this crossing is over the road on which cars drive north-south
  const e = beside(c, 1, 0), so = beside(c, 0, 1);
  for (const s of [-1, 1]) { if (e) link(at(c, 1, s), at(e, -1, s)); if (so) link(at(c, s, 1), at(so, s, -1)); }
}
export function walkRoute(from, to) {
  const near = (p) => walkNodes.reduce((b, n) => { const d = Math.hypot(n.x - p.x, n.z - p.z); return d < b.d ? { n, d } : b; }, { d: 1e9 }).n;
  const s = near(from), e = near(to), dist = new Map([[s, 0]]), prev = new Map(), open = new Set([s]), done = new Set();
  while (open.size) { let n = null, bd = 1e9; for (const o of open) { const d = dist.get(o) + Math.hypot(o.x - e.x, o.z - e.z); if (d < bd) { bd = d; n = o; } } if (n === e) break; open.delete(n); done.add(n);
    for (const l of n.links) { const m = l.a === n ? l.b : l.a; if (done.has(m)) continue; const d = dist.get(n) + l.length + (l.cross ? 6 : 0); if (d < (dist.get(m) ?? 1e9)) { dist.set(m, d); prev.set(m, { n, l }); open.add(m); } } }
  const out = [{ x: to.x, z: to.z }]; let n = e; while (n) { const p = prev.get(n); out.unshift({ x: n.x, z: n.z, cross: p?.l.cross ?? null }); n = p?.n; } return out;
}

// ---------- things on the street ----------
export const lamps = [], trees = [], props = [], parked = [];
const free = (x, z, r = 3) => !SHOPS.some((b) => { const d = door(b); return Math.abs(x - d.x) < (b.kind === 'garage' ? 8 : 3 + r) && Math.abs(z - d.z) < 10; });
function along(ax, az, bx, bz, nx, nz, shore) { // one side of one stretch of road. n = direction away from the road
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
  const at = (s, o) => ({ x: ax + ux * s + nx * o, z: az + uz * s + nz * o });
  for (let s = 16; s < L - 12; s += 29) lamps.push({ ...at(s, ROAD + 0.55), nx: -nx, nz: -nz });
  for (let s = 23; s < L - 14; s += shore ? 11.6 : 14.5) { const p = at(s, ROAD + 1.0); if (free(p.x, p.z) && !lamps.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < 2.2)) trees.push({ ...p, kind: shore || (Math.abs(nx) > 0 && Math.abs(ax) < 1) || rnd() < 0.35 ? 'palm' : 'leaf', s: 0.85 + rnd() * 0.35, r: rnd() * 6.28 }); }
  const put = (kind, s, o, extra = {}) => { const p = at(s, o); if (free(p.x, p.z, 1)) props.push({ kind, ...p, r: Math.atan2(-nx, -nz), ...extra }); };
  put('fire_hydrant', 18 + rnd() * 4, ROAD + 0.7); put('metal_trash_can', 40 + rnd() * 20, ROAD + 0.8);
  if (L > 80) { put('painted_wooden_bench', 33.5, ROAD + 1.3, { r: Math.atan2(nx, nz) }); if (rnd() < 0.6) put('utility_box_01', 62 + rnd() * 8, ROAD + 0.9); }
  for (let s = 19; s < L - 22; s += 6.6) if (rnd() < 0.42) { const p = at(s, PARK - 0.25); if (free(p.x, p.z, 4)) parked.push({ ...p, h: Math.atan2(-nz * 1, nx * 1) }); }
}
const furnish = (c) => {
  const e = c.i === 4 ? null : crossing(c.i + 1, c.j), s = crossing(c.i, c.j + 1);
  if (e) for (const k of [-1, 1]) along(c.x, c.z, e.x, e.z, 0, k, c.j === 3);
  if (s) for (const k of [-1, 1]) along(c.x, c.z, s.x, s.z, k, 0, false);
};
for (const c of crossings) if (c.i < 5) furnish(c);
// parked cars look the way the traffic goes on their side
const turn = (p) => { const onAvenue = AVENUES.some((x) => Math.abs(p.x - x) < 7) && !STREETS.some((z) => Math.abs(p.z - z) < 7); p.h = onAvenue ? (AVENUES.some((x) => p.x > x && p.x - x < 7) ? Math.PI : 0) : (STREETS.some((z) => p.z > z && p.z - z < 7) ? Math.PI / 2 : -Math.PI / 2); };
parked.forEach(turn);
const park = greens.find((g) => g.kind === 'park');
for (let k = 0; k < 26; k++) { const x = park.x0 + 4 + rnd() * (park.x1 - park.x0 - 8), z = park.z0 + 4 + rnd() * (park.z1 - park.z0 - 8), mx = (park.x0 + park.x1) / 2, mz = (park.z0 + park.z1) / 2; if (Math.hypot(x - mx, z - mz) > 13 && Math.abs(x - mx) > 4 && Math.abs(z - mz) > 4 && !trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) trees.push({ x, z, kind: rnd() < 0.25 ? 'palm' : 'leaf', s: 1 + rnd() * 0.5, r: rnd() * 6.28 }); }
for (const g of greens) if (g.kind === 'garden') for (let k = 0; k < 14; k++) { const x = g.x0 + 3 + rnd() * (g.x1 - g.x0 - 6), z = (g.z0 + g.z1) / 2 + (rnd() - 0.5) * 18; trees.push({ x, z, kind: rnd() < 0.4 ? 'palm' : 'leaf', s: 0.7 + rnd() * 0.5, r: rnd() * 6.28 }); }
for (let k = 0; k < 90; k++) { const x = -262 - rnd() * 90, z = -200 + rnd() * 318; trees.push({ x, z, kind: rnd() < 0.3 ? 'palm' : 'leaf', s: 0.9 + rnd() * 0.7, r: rnd() * 6.28 }); } // the woods in the west
for (let k = 0; k < 34; k++) { const x = -235 + rnd() * 440, z = 126 + rnd() * 14; if (Math.abs(x) > 9) trees.push({ x, z, kind: 'palm', s: 0.9 + rnd() * 0.5, r: rnd() * 6.28 }); }
const cart = place('cafe'); props.push({ kind: 'CoffeeCart_01', x: cart.x, z: cart.z, r: 0 }, { kind: 'outdoor_table_chair_set_01', x: 55, z: -14, r: 0.4 }, { kind: 'outdoor_table_chair_set_01', x: 65, z: -14.5, r: 1.9 });
for (const b of buildings) if (b.style === 'deco' && b.front === 's' && !b.room) for (const s of [-1, 1]) props.push({ kind: rnd() < 0.5 ? 'planter_box_03' : 'outdoor_table_chair_set_01', x: b.x + s * b.w * 0.3, z: b.z + b.d / 2 + 0.95, r: s > 0 ? 0 : Math.PI });
for (const b of blocks) if (b.yard) for (let k = 0; k < 9; k++) props.push({ kind: pick(['trashbag', 'cardboard_box_01', 'concrete_road_barrier', 'trashbag']), x: b.yard.x0 + 6 + rnd() * (b.yard.x1 - b.yard.x0 - 12), z: rnd() < 0.5 ? b.yard.z0 + 1.2 : b.yard.z1 - 1.2, r: rnd() * 6.28 });
export const boats = DOCKS.slice(1).flatMap((d, k) => [{ x: QUAY + 14 + k * 2, z: d.z - 4.0, h: Math.PI / 2 }, { x: QUAY + 33, z: d.z + 4.0, h: Math.PI / 2 }]);
export const SPAWN = { x: place('home').x, z: place('home').z + 3.2, h: 0 };
export { free as clearOfDoors };

// ---------- what stands on the island (after everything else, so that the city never changes) ----------
export const villas = [], reeds = [], mangroves = [], STOPS = [];
{
  const names = ['Pelican Lounge', 'Casa Mirador', 'Tiki Sonora', 'The Orchid Room', 'Hotel Solenne', 'Palmetto Suites', 'Cinema Aurora', 'Lucky Heron Bowling', 'Azul Oyster Bar', 'Moonwake Club', 'Hotel Cassia', 'Gelato Nonna Pia', 'Sol y Sombra', 'Glasshouse Spa']; let k = 0;
  const nDeco = buildings.length; const kinds = [['works', 'Air Freight Yard'], ['resort', 'Solenne Resorts'], ['suburb', 'Mirador Gardens'], ['night', 'Orchid Mile'], ['plaza', 'Cassia Gardens'], ['suburb', 'Mirador Gardens']];
  for (let j = 0; j < 2; j++) for (let i = 5; i < 8; i++) {
    const [kind, name] = kinds[j * 3 + i - 5], x0 = AVENUES[i] + ROAD, x1 = AVENUES[i + 1] - ROAD, z0 = STREETS[j] + ROAD, z1 = STREETS[j + 1] - ROAD, a = { x0: x0 + WALK, x1: x1 - WALK, z0: z0 + WALK, z1: z1 - WALK }, b = { i, j, x0, x1, z0, z1, kind, name, isle: true, inner: a }; blocks.push(b);
    const sign = (x, z, w, d, front, floors) => building({ x, z, w, d, front, style: 'deco', floors, tint: pick(PASTEL), neon: names[k++ % names.length], hue: rnd() });
    if (kind === 'works') { building({ x: a.x0 + 24, z: a.z0 + 13, w: 48, d: 26, front: 'n', style: 'works', floors: 1, floorH: 9, tint: 0x8fa6ad }); building({ x: a.x0 + 73, z: a.z0 + 13, w: 44, d: 26, front: 'n', style: 'works', floors: 1, floorH: 7, tint: 0xb7aa92 }); building({ x: a.x0 + 47, z: a.z1 - 11, w: 94, d: 22, front: 's', style: 'brick', floors: 3, tint: 0xa8745c, neon: 'Tradewind Cargo', hue: 0.55 }); b.yard = { x0: a.x0, x1: a.x1, z0: a.z0 + 26, z1: a.z1 - 22 }; }
    else if (kind === 'resort') { sign(a.x0 + 24, a.z0 + 12, 48, 24, 'n', 6); tower(a.x0 + 74, a.z0 + 14, 40, 28, 'n', 17); row(a.x0, a.x1, a.z1 - 12, 24, 's', (x, z, w, d, f) => sign(x, z, w, d, f, 4 + Math.floor(rnd() * 3))); b.yard = { x0: a.x0, x1: a.x1, z0: a.z0 + 28, z1: a.z1 - 24 }; }
    else if (kind === 'night') { row(a.x0, a.x1, a.z0 + 11, 22, 'n', (x, z, w, d, f) => sign(x, z, w, d, f, 2 + Math.floor(rnd() * 3))); row(a.x0, a.x1, a.z1 - 11, 22, 's', (x, z, w, d, f) => sign(x, z, w, d, f, 2 + Math.floor(rnd() * 2))); b.yard = { x0: a.x0, x1: a.x1, z0: a.z0 + 22, z1: a.z1 - 22 }; }
    else if (kind === 'plaza') greens.push({ ...a, kind: 'park', isle: true });
    else { greens.push({ ...a, kind: 'garden', isle: true }); for (let q = 0; q < 4; q++) for (const s of [0, 1]) { const w = (a.x1 - a.x0) / 4, x = a.x0 + w * (q + 0.5), z = s ? a.z1 - 14 : a.z0 + 14; houses.push({ x, z, w: 13 + rnd() * 2.5, d: 9.5 + rnd() * 1.5, front: s ? 's' : 'n', tint: pick(PASTEL), floors: rnd() < 0.5 ? 2 : 1, drive: x + w * 0.36, isle: true }); } }
  }
  // the airport: terminal and hangars on Airport Road, the runway behind them
  building({ x: 780, z: -190, w: 120, d: 24, front: 's', style: 'glass', floors: 2, floorH: 5.2, tint: 0xe8ecec, neon: 'Pelican Key Airport', hue: 0.52, terminal: true }); building({ x: 668, z: -190, w: 56, d: 24, front: 's', style: 'works', floors: 1, floorH: 10, tint: 0x9fb0b5, hangar: true }); building({ x: 898, z: -190, w: 60, d: 24, front: 's', style: 'works', floors: 1, floorH: 10, tint: 0xb9b2a2, hangar: true });
  for (let q = 0; q < 7; q++) villas.push({ x: 624 + q * 50, z: 45, w: 24 + rnd() * 5, d: 13, flip: rnd() < 0.5, tint: pick([0xf5f2ea, 0xf0e6d6, 0xe7ebea, 0xf3ddd0]), pool: true });
  const from = [trees.length, props.length, parked.length]; for (const c of crossings) if (c.i > 4) furnish(c); parked.slice(from[2]).forEach(turn);
  for (let p = parked.length - 1; p >= from[2]; p--) if (parked[p].z > 15 && villas.some((v) => Math.abs(parked[p].x - v.x - v.w * 0.32 * (v.flip ? -1 : 1)) < 5)) parked.splice(p, 1); // villa drives stay free
  for (const s of [-1, 1]) for (let x = 275; x < 580; x += 27) lamps.push({ x, z: BRIDGE.z + s * (ROAD + 0.55), nx: 0, nz: -s, y: bridgeY(x) });
  const plaza = greens.find((g) => g.isle && g.kind === 'park'), px = (plaza.x0 + plaza.x1) / 2, pz = (plaza.z0 + plaza.z1) / 2; for (let q = 0; q < 24; q++) { const x = plaza.x0 + 4 + rnd() * (plaza.x1 - plaza.x0 - 8), z = plaza.z0 + 4 + rnd() * (plaza.z1 - plaza.z0 - 8); if (Math.hypot(x - px, z - pz) > 13 && Math.abs(x - px) > 4 && Math.abs(z - pz) > 4 && !trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) trees.push({ x, z, kind: rnd() < 0.6 ? 'palm' : 'leaf', s: 0.9 + rnd() * 0.5, r: rnd() * 6.28 }); }
  for (const g of greens) if (g.isle && g.kind === 'garden') for (let q = 0; q < 14; q++) trees.push({ x: g.x0 + 3 + rnd() * (g.x1 - g.x0 - 6), z: (g.z0 + g.z1) / 2 + (rnd() - 0.5) * 18, kind: rnd() < 0.5 ? 'palm' : 'leaf', s: 0.7 + rnd() * 0.5, r: rnd() * 6.28 });
  for (let q = 0; q < 34; q++) { const x = 600 + rnd() * 370, z = 62 + rnd() * 9; if (groundHeight(x, z) > -0.5) trees.push({ x, z, kind: 'palm', s: 0.8 + rnd() * 0.6, r: rnd() * 6.28 }); }
  for (let q = 0; q < 420 && trees.length < 1e4; q++) { const x = 985 + rnd() * 190, z = -205 + rnd() * 235, h = groundHeight(x, z), top = Math.hypot(x - HILL.x, z - HILL.z); if (h < 0.05 || top < 17 || Math.abs(Math.hypot(x - 1000, z + 60) - 6) < 0) continue; if (rnd() < 0.62) trees.push({ x, z, kind: h > 6 || rnd() < 0.6 ? 'leaf' : 'palm', s: 0.9 + rnd() * 0.9, r: rnd() * 6.28, wild: true }); }
  for (let q = 0; q < 2600; q++) { const x = 988 + rnd() * 200, z = 26 + rnd() * 74, h = groundHeight(x, z); if (h > SEA - 0.35 && h < SEA + 0.75) (q % 34 ? reeds : mangroves).push({ x, z, y: h, r: rnd() * 6.28, s: 0.8 + rnd() * 0.7 }); }
  void nDeco;
  PLACES.push({ id: 'airport', kind: 'spot', name: 'Pelican Key Airport', x: 780, z: -176 }, { id: 'light', kind: 'spot', name: 'Old Cass lighthouse', x: HILL.x - 8, z: HILL.z + 6 }, { id: 'orchid', kind: 'spot', name: 'Orchid Mile', x: 660, z: 3 }, { id: 'wetland', kind: 'spot', name: 'Heron Wetland', x: 982, z: 34 }, { id: 'bridge', kind: 'spot', name: 'Solenne Bridge', x: 422, z: BRIDGE.z });
  // bus stops: a place on the pavement, and the place in the lane where the bus waits
  for (const [name, i, j, dir, s] of [['Lumen Beach', 1, 3, 1, 62], ['Fennick Park', 2, 1, 1, 66], ['Quay Road', 4, 2, 0, 40], ['Summit Street', 1, 0, 1, 40], ['Airport', 6, 0, 1, 60], ['Orchid Mile', 6, 2, 3, 50], ['Villa Drive', 8, 2, 3, 50]]) { const l = laneFrom(crossing(i, j), dir), x = l.a.x + l.dx * s, z = l.a.z + l.dz * s, o = WALKWAY - LANE - 0.7; l.stop = s; STOPS.push({ name, lane: l, s, x: x - l.dz * o, z: z + l.dx * o, nx: l.dz, nz: -l.dx }); }
  for (let p = parked.length - 1; p >= 0; p--) if (STOPS.some((o) => Math.hypot(o.x - parked[p].x, o.z - parked[p].z) < 19)) parked.splice(p, 1);
  for (let p = trees.length - 1; p >= 0; p--) if (STOPS.some((o) => Math.hypot(o.x - trees[p].x, o.z - trees[p].z) < 3.2)) trees.splice(p, 1);
  for (let p = props.length - 1; p >= 0; p--) if (STOPS.some((o) => Math.hypot(o.x - props[p].x, o.z - props[p].z) < 3)) props.splice(p, 1);
}
