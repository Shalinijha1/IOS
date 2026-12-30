// Checks that everything that worked before still works. Needs Playwright.
// Run with:  npm test        (pictures are saved in the folder given as an argument, if any)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const start = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'start.js');
const server = spawn(process.execPath, [start, '--no-open']);
let browser;
try {
  const url = await new Promise((ok, fail) => {
    server.stdout.on('data', (d) => { const m = /http:\S+/.exec(d); if (m) ok(m[0]); });
    server.on('exit', () => fail(new Error('The server stopped')));
  });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon/.test(m.text() + m.location().url)) problems.push(`${m.text()} ${m.location().url}`); });
  await page.goto(url);
  await page.waitForFunction(() => window.nightDrive?.drive.distance > 0.5, null, { timeout: 30000 })
    .catch((e) => { throw new Error(`The scene did not start. ${problems.join(' | ') || e.message}`); });

  // 1. It drives by itself, the wheels turn forwards, and the camera is behind the car.
  const moving = await page.evaluate(async () => {
    const { drive, car, camera } = nightDrive;
    const before = { d: drive.distance, r: car.wheels.map((w) => w.rotation.x) };
    car.update(0.1);
    const turned = car.wheels.map((w, i) => w.rotation.x - before.r[i]);
    await new Promise((ok) => setTimeout(ok, 700));
    return { more: drive.distance - before.d, turned, behind: camera.position.z - car.group.position.z, sameX: camera.position.x === car.group.position.x };
  });
  assert.ok(moving.more > 0, 'the car drives');
  assert.ok(moving.turned.every((t) => t < 0), 'all four wheels turn forwards');
  assert.ok(moving.behind > 5 && moving.sameX, 'the camera is behind the car');
  await page.evaluate(() => nightDrive.renderer.setAnimationLoop(null)); // from here on, one picture at a time

  // 2. Every model has a believable size, stands on the ground and faces the right way.
  const sizes = await page.evaluate(async () => {
    const { THREE, models } = nightDrive;
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const out = {};
    for (const name of Object.keys(models)) {
      const { scene } = await new GLTFLoader().loadAsync(`./models/${name}.glb`);
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(scene, true);
      const size = box.getSize(new THREE.Vector3()).toArray(), z = {}, wheels = {};
      scene.traverse((o) => {
        if (o.isMesh) (z[o.material.name] ??= new THREE.Box3()).expandByObject(o, true);
        if (/^wheel_/.test(o.name)) { const b = new THREE.Box3().setFromObject(o, true); wheels[o.name] = { p: o.position.toArray(), c: b.getCenter(new THREE.Vector3()).toArray(), low: b.min.y }; }
      });
      const mid = (m) => z[m] && (z[m].min.z + z[m].max.z) / 2;
      out[name] = { size, floor: box.min.y, head: mid('headlight'), tail: mid('taillight'), lamp: mid('lamp'), wheels };
    }
    return out;
  });
  const range = { // width, height, length in metres: [smallest, largest]
    car_sports: [[1.9, 2.15], [1.1, 1.3], [4.4, 4.75]], car_sedan: [[1.8, 2.15], [1.4, 1.55], [4.6, 4.9]],
    car_hatch: [[1.7, 2.05], [1.45, 1.6], [3.9, 4.15]], car_suv: [[1.85, 2.25], [1.65, 1.85], [4.7, 4.95]],
    car_police: [[1.8, 2.15], [1.5, 1.75], [4.8, 5.15]], palm: [[3.5, 7], [7.5, 10], [3.5, 7]], street_light: [[0.4, 0.7], [7, 7.7], [2, 3]],
    hotel_velmare: [[16, 19], [16, 26], [13, 19]], hotel_orisol: [[17, 20], [13, 22], [13, 18]],
    hotel_lunetta: [[14, 17], [18, 28], [13, 19]], hotel_zefira: [[16, 20], [16, 26], [13, 18]],
  };
  for (const [name, limits] of Object.entries(range)) {
    limits.forEach(([low, high], i) => assert.ok(sizes[name].size[i] >= low && sizes[name].size[i] <= high, `${name}: ${'width height length'.split(' ')[i]} is ${sizes[name].size[i].toFixed(2)} m`));
    assert.ok(Math.abs(sizes[name].floor) < 0.03, `${name} stands on the ground (${sizes[name].floor})`);
    if (name.startsWith('car_')) {
      assert.ok(sizes[name].head < -1.5 && sizes[name].tail > 1.5, `${name} faces forwards`);
      assert.equal(Object.keys(sizes[name].wheels).length, 4, `${name} has four separate wheels`);
      for (const w of Object.values(sizes[name].wheels)) {
        assert.ok(Math.abs(w.p[1] - w.c[1]) < 0.01 && Math.abs(w.p[2] - w.c[2]) < 0.01, `${name}: a wheel turns around its middle`);
        assert.ok(Math.abs(w.low) < 0.01, `${name}: the tyres touch the road`);
      }
    }
  }
  assert.ok(sizes.street_light.lamp < -1.5, 'the lamp hangs in front of the pole');

  // 3. Materials: physical, all with their own roughness, metal is metal, paint has clearcoat.
  const look = await page.evaluate(async () => {
    const { surfaces } = await import('./src/materials.js');
    const { car, scene, textures, maxAnisotropy } = nightDrive, types = new Set();
    scene.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) types.add(o.material.type); });
    return { surfaces, types: [...types], paint: [car.materials.paint.clearcoat, car.materials.paint.type], ani: Object.values(textures).map((t) => t.anisotropy), maxAnisotropy };
  });
  const rough = Object.values(look.surfaces).map((s) => s.roughness);
  assert.equal(new Set(rough).size, rough.length, 'every material has its own roughness');
  for (const m of ['chrome', 'rim', 'pole', 'window_frame']) assert.equal(look.surfaces[m].metalness, 1, m);
  assert.deepEqual(look.types, ['MeshPhysicalMaterial']);
  assert.deepEqual(look.paint, [1, 'MeshPhysicalMaterial']);
  assert.ok(look.ani.length === 5 && look.ani.every((a) => a === look.maxAnisotropy), 'anisotropy is at the maximum');

  // 4. The street has no gaps and covers the view, at the start and very far away.
  const visit = (d) => page.evaluate((distance) => {
    const { drive, street, renderer, draw } = nightDrive;
    drive.distance = distance;
    draw();
    // Where the street lights really are, seen from the car.
    const m = street.kinds.street_light.mesh.instanceMatrix.array, z = new Set();
    for (let i = 0; i < m.length; i += 16) if (m[i + 15]) z.add(Math.round((m[i + 14] + street.group.position.z) * 100) / 100);
    return { bridge: nightDrive.bridge.group.position.z, z: [...z].sort((a, b) => a - b), calls: renderer.info.render.calls, used: Object.fromEntries(Object.entries(street.kinds).map(([k, v]) => [k, v.used])) };
  }, d);
  let last;
  for (const distance of [10, 1000, 1e6, 1e8]) {
    last = await visit(distance);
    // One lamp is missing where the drawbridge is, and only there.
    let row = last.z;
    if (last.bridge > row[0] && last.bridge < row.at(-1)) {
      assert.ok(row.every((z) => Math.abs(z - last.bridge) > 5), 'no lamp stands in the canal');
      row = [...row, last.bridge].sort((a, b) => a - b);
    }
    assert.equal(row.length, 60, 'a row of 60 street lights on each side');
    for (let i = 1; i < row.length; i++) assert.ok(Math.abs(row[i] - row[i - 1] - 40 / 3) < 0.03, 'no gaps between blocks');
    assert.ok(last.z.at(-1) > 9 && last.z[0] < -700, 'the street reaches from behind the camera into the haze');
    if (shots) await page.screenshot({ path: path.join(shots, `${distance}m.png`) });
  }
  assert.ok(last.used.palm >= 200 && last.used.street_light >= 100 && last.used.window > 1000, 'the street is full');
  assert.ok(last.used.car_sedan + last.used.car_hatch + last.used.car_suv > 120, 'many parked cars');
  assert.ok(last.calls < 450, `few draw calls (${last.calls})`);

  // 5. No palm tree is the same as another one.
  const palms = await page.evaluate(() => {
    const k = nightDrive.street.kinds.palm, m = k.mesh.instanceMatrix.array, all = [];
    for (let i = 0; i < m.length; i += 16) if (m[i + 15]) all.push([...m.slice(i, i + 11)].map((v) => v.toFixed(3)).join());
    return [all.length, new Set(all).size];
  });
  assert.equal(palms[0], palms[1], 'every palm differs in height, direction and tilt');

  // 6. No jump in the picture where the counting of metres starts again (every 4000 m).
  const jump = await page.evaluate(() => {
    const { drive, draw, renderer } = nightDrive, gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const take = (d) => { drive.distance = d; draw(); const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const differ = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
    const a = take(3999.998), b = take(4000.002), c = take(3990), d = take(3990.004);
    return { atSeam: differ(a, b), normal: differ(c, d), other: differ(a, c) };
  });
  assert.ok(jump.atSeam < jump.normal * 2 + 0.2, `no visible jump: ${JSON.stringify(jump)}`);

  // 7. Phone shape.
  await page.setViewportSize({ width: 390, height: 700 });
  await page.waitForFunction(() => nightDrive.renderer.domElement.clientWidth === 390, null, { timeout: 5000 });
  assert.ok(await page.evaluate(() => { const r = document.getElementById('stats').getBoundingClientRect(); return r.left >= 0 && r.right <= 390; }), 'the panel fits on a phone');

  assert.deepEqual(problems, []);
  console.log('All checks passed', JSON.stringify({ calls: last.calls, used: last.used, jump }));
} finally {
  await browser?.close();
  server.kill();
}
