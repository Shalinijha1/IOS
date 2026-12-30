// Quick checks of the city's plan, without a browser: node tests/sim.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public'), L = await import('../public/src/layout.js');
let n = 0; const test = (name, f) => { f(); n++; console.log('ok  ' + name); };
const hits = (b, x, z, m = 0) => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m, all = [...L.buildings, ...L.houses];

test('no two buildings stand in each other', () => { for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j]; assert(!(Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.05 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.05), `${i} and ${j}`); } });
test('no building stands on a road', () => { for (const b of all) { for (const x of L.AVENUES) if (b.z > L.STREETS[0] - 7 && b.z < L.STREETS[3] + 7) assert(Math.abs(b.x - x) >= b.w / 2 + 7, `building ${b.x},${b.z}`); for (const z of L.STREETS) if (Math.abs(b.x) < 247) assert(Math.abs(b.z - z) >= b.d / 2 + 7, `building ${b.x},${b.z}`); } });
test('a road route exists between any two places', () => { for (const a of L.PLACES) for (const b of L.PLACES) { const r = L.route(a, b); assert(r.length >= 2); for (let i = 1; i < r.length; i++) assert(Math.abs(r[i].x - r[i - 1].x) < 0.01 || Math.abs(r[i].z - r[i - 1].z) < 0.01, 'route leaves the road'); } });
test('walking routes do not go through buildings', () => { const p = L.PLACES.filter((q) => q.z < 118 && q.x < 240); for (const a of p) for (const b of p) { const r = L.walkRoute(a, b); for (let i = 2; i < r.length - 1; i++) for (let t = 0; t <= 1; t += 0.05) { const x = r[i - 1].x + (r[i].x - r[i - 1].x) * t, z = r[i - 1].z + (r[i].z - r[i - 1].z) * t; assert(!all.some((q) => hits(q, x, z)), `${a.name} to ${b.name}`); } } });
test('traffic lights never give green to both roads', () => { for (const c of L.crossings) for (let t = 0; t < 120; t += 0.5) assert(!(L.lightFor(c, true, t) === 0 && L.lightFor(c, false, t) === 0)); });
test('every lane leads on to another lane', () => { for (const l of L.lanes) assert(L.nextLanes(l).length > 0); });
test('all files that the page needs are there', () => { const seen = new Set(), go = (f) => { if (seen.has(f)) return; seen.add(f); assert(fs.existsSync(f), 'missing ' + f); if (!/\.m?js$/.test(f)) return; const s = fs.readFileSync(f, 'utf8'); for (const m of s.matchAll(/(?:from|import)\s*['"](\.[^'"]+)['"]/g)) go(path.join(path.dirname(f), m[1])); for (const m of s.matchAll(/from\s*['"]three\/addons\/([^'"]+)['"]/g)) go(path.join(root, 'lib/addons', m[1])); }; go(path.join(root, 'src/main.js')); go(path.join(root, 'style.css')); assert(seen.size > 25); });
test('the page asks nothing from the internet', () => { for (const f of ['index.html', 'style.css', ...fs.readdirSync(path.join(root, 'src')).map((x) => 'src/' + x)]) { const s = fs.readFileSync(path.join(root, f), 'utf8'); for (const m of s.matchAll(/https?:\/\/[^'"\s)<>]+/g)) assert(m[0].startsWith('http://www.w3.org/'), `${f}: ${m[0]}`); } });
console.log(`${n} checks passed`);
