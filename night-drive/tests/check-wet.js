// Checks the wet road, the helicopter, the fog light, the motion blur and the drawbridge.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'start.js'), '--no-open']);
let browser;
try {
  const url = await new Promise((ok, fail) => {
    server.stdout.on('data', (d) => { const m = /http:\S+/.exec(d); if (m) ok(m[0]); });
    server.on('exit', () => fail(new Error('The server stopped')));
  });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon/.test(m.text() + m.location().url)) problems.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.nightDrive, null, { timeout: 30000 }).catch(() => { throw new Error(`The scene did not start. ${problems.join(' | ')}`); });
  await page.evaluate(() => {
    const N = nightDrive, gl = N.renderer.getContext();
    N.renderer.setAnimationLoop(null);
    window.grab = () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return { p, w, h }; };
    window.shot = (dt) => { N.draw(dt); return grab(); };
    window.sumAt = (g, x, y) => { const i = (y * g.w + x) * 4; return g.p[i] + g.p[i + 1] + g.p[i + 2]; };
    window.toScreen = (x, y, z) => { const v = new N.THREE.Vector3(x, y, z).project(N.camera); return [(v.x + 1) / 2 * 480, (v.y + 1) / 2 * 270]; };
    window.puddles = N.ground.road[0].material.userData.puddles;
    window.quiet = N.bloom.strength;
    N.drive.distance = 137; N.draw();
  });

  // 1. The reflection of a lamp in the air is exactly where a mirror would show it.
  const mirror = await page.evaluate(() => {
    const N = nightDrive, { THREE } = N, out = [];
    N.bloom.strength = 0;
    const cars = [N.car.group, ...N.police.cars.map((c) => c.group)];
    cars.forEach((c) => { c.visible = false; });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.5, 2.5) }));
    ball.castShadow = false;
    N.scene.add(ball);
    const find = (spot, wet) => {
      puddles.value = wet;
      ball.position.set(...spot); ball.visible = true;
      const on = shot(); ball.visible = false;
      const off = shot(), [, ballY] = toScreen(...spot), [, low] = toScreen(spot[0], 0.1, spot[2]);
      let sx = 0, sy = 0, sum = 0, most = 0;
      for (let y = 0; y < Math.min(low, ballY - 5); y++) for (let x = 0; x < on.w; x++) {
        const d = Math.max(0, sumAt(on, x, y) - sumAt(off, x, y) - 6);
        sx += d * (x + 0.5); sy += d * (y + 0.5); sum += d; most = Math.max(most, d);
      }
      return { x: sx / sum, y: sy / sum, sum, most };
    };
    for (const spot of [[-1.5, 1.6, -9], [2.4, 2.6, -14], [0, 1, -5]]) {
      const seen = find(spot, 1), [x, y] = toScreen(spot[0], -spot[1], spot[2]);
      out.push({ off: Math.hypot(seen.x - x, seen.y - y), sharp: seen.most, soft: find(spot, -1).most });
    }
    N.scene.remove(ball); puddles.value = 0; N.bloom.strength = quiet;
    cars.forEach((c) => { c.visible = true; });
    return out;
  });
  for (const m of mirror) {
    assert.ok(m.off < 2.5, `the reflection is at the right place: ${JSON.stringify(mirror)}`);
    // Screen values: 1.6 times brighter on the screen is about 3 times as much light.
    assert.ok(m.sharp > m.soft * 1.6 && m.soft > 0, `sharp in puddles, weak and soft elsewhere: ${JSON.stringify(mirror)}`);
  }

  // 2. The helicopter is above you and in view. Its light really falls on the road and the car.
  const search = await page.evaluate(() => {
    const N = nightDrive, { helicopter: h } = N, strength = h.light.intensity;
    let inView = true;
    for (let t = 0; t < 120; t += 0.7) { h.update(t, N.car.group.position, 1); const [x, y] = toScreen(...h.group.position); inView &&= x > 40 && x < 440 && y > 150 && y < 262 && h.group.position.y > 9; }
    N.draw(); N.beams.mesh.visible = false;
    const on = shot(), keep = h.update;
    h.update = (...a) => { keep(...a); h.light.intensity = 0; };
    const off = shot(); h.update = keep; N.draw(); N.beams.mesh.visible = true;
    const gain = (x, y, z) => { const [a, b] = toScreen(x, y, z).map(Math.round); let s = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) s += sumAt(on, a + i, b + j) - sumAt(off, a + i, b + j); return s / 49; };
    // 3. The beam in the air: brightest at the lamp, fading, without a hard edge.
    // Drawn alone on black, so nothing behind it is measured.
    const { THREE } = N, target = new THREE.WebGLRenderTarget(480, 270, { type: THREE.FloatType });
    let size = 1;
    const far = new THREE.DataTexture(new Float32Array([1]), 1, 1, THREE.RedFormat, THREE.FloatType); far.needsUpdate = true;
    const alone = (first, count) => {
      const g = N.beams.geometry, keepCount = g.instanceCount, w = 480 * size, height = 270 * size, p = new Float32Array(w * height * 4);
      target.setSize(w, height);
      g.instanceCount = count;
      N.renderer.setRenderTarget(target); N.renderer.setClearColor(0, 0); N.renderer.clear();
      N.beams.draw(N.renderer, N.camera, target, far);
      N.renderer.readRenderTargetPixels(target, 0, 0, w, height, p);
      N.renderer.setRenderTarget(null); g.instanceCount = keepCount;
      return (x, y) => p[(Math.round(y) * w + Math.round(x)) * 4 + 1];
    };
    const beam = alone(0, 1);
    let most = 0;
    for (let y = 1; y < 268; y++) for (let x = 1; x < 478; x++) most = Math.max(most, beam(x, y));
    // Biggest step between two pixels. With 4 times as many pixels a soft slope gets about
    // 4 times smaller steps, but a hard edge stays just as big.
    const quarter = toScreen(...h.lamp.clone().lerp(h.aim, 0.25))[1];
    const step = (s) => {
      size = s;
      const look = alone(0, 1);
      let big = 0;
      for (let y = s; y < quarter * s; y++) for (let x = 1; x < 480 * s - 2; x++) big = Math.max(big, Math.abs(look(x, y) - look(x + 1, y)));
      size = 1;
      return big / most;
    };
    const edge = step(4) / step(1);
    const along = [0.1, 0.3, 0.5, 0.8].map((s) => beam(...toScreen(...h.lamp.clone().lerp(h.aim, s))) / most);
    const all = alone(0, N.beams.geometry.instanceCount), z = N.drive.distance % (40 / 3) - 2.5 * 40 / 3;
    const lampFog = all(...toScreen(5.63, 5.6, z)) - beam(...toScreen(5.63, 5.6, z));
    return { inView, strength, road: gain(1.6, 0, -1), car: gain(0.1, 1.12, 0), edge, along, lampFog };
  });
  assert.ok(search.inView, 'the helicopter stays in the picture');
  assert.ok(search.road > 12 && search.car > 4, `the searchlight lights the road and the car: ${JSON.stringify(search)}`);
  assert.ok(search.along[0] > search.along[1] && search.along[1] > search.along[2] && search.along[2] > search.along[3] && search.along[2] > 0.03, `the beam fades away from the lamp: ${JSON.stringify(search)}`);
  assert.ok(search.edge < 0.35, `the beam has no hard edges: ${JSON.stringify(search)}`);
  assert.ok(search.lampFog > 0.01, `light in the fog under the street lamps: ${JSON.stringify(search)}`);

  // 4. Motion blur: the last effect, none in a still picture, more with speed, car and signs sharp.
  const blur = await page.evaluate(() => {
    const N = nightDrive, passes = N.composer.passes, out = { last: passes.at(-1) === N.motion };
    const test = (speed) => {
      const dt = 1 / 60;
      N.drive.speed = N.drive.cruise = speed; N.drive.distance = 1500; N.draw(0); N.draw(0);
      const still = grab();
      N.drive.distance = 1500 - speed * dt; N.draw(0); N.drive.distance = 1500;
      const moving = shot(dt), mask = new Float32Array(480 * 270 * 4);
      let sharp = 0, sharpCount = 0, rest = 0, restCount = 0;
      for (const t of [N.composer.renderTarget1, N.composer.renderTarget2]) {
        const b = new Uint16Array(480 * 270 * 4); N.renderer.readRenderTargetPixels(t, 0, 0, 480, 270, b);
        const a = N.THREE.DataUtils.fromHalfFloat, marks = []; for (let i = 3; i < b.length; i += 4) marks.push(a(b[i]));
        if (marks.every((m) => m >= 0)) marks.forEach((m, i) => { mask[i] = m; });
      }
      for (let y = 0; y < 270; y++) for (let x = 0; x < 480; x++) {
        const k = y * 480 + x, e = Math.abs(sumAt(moving, x, y) - sumAt(still, x, y));
        if (mask[k] > 0.99) { sharp = Math.max(sharp, e); sharpCount++; } else if (mask[k] < 0.01) { rest += e; restCount++; }
      }
      const [cx, cy] = toScreen(N.car.group.position.x, 0.8, 0).map(Math.round);
      return { sharp, sharpCount, rest: rest / restCount, carMarked: mask[cy * 480 + cx] };
    };
    out.slow = test(10); out.normal = test(26); out.fast = test(26 * 2);
    N.drive.speed = N.drive.cruise = 26;
    return out;
  });
  assert.ok(blur.last, 'motion blur is the last effect');
  for (const b of [blur.slow, blur.normal, blur.fast]) assert.ok(b.sharp <= 3 && b.sharpCount > 3000 && b.carMarked > 0.99, `your car and the signs stay sharp: ${JSON.stringify(blur)}`);
  assert.ok(blur.slow.rest < blur.normal.rest && blur.normal.rest < blur.fast.rest && blur.slow.rest > 0, `more blur with speed: ${JSON.stringify(blur)}`);

  // 5. At high speed the view gets a little wider, with a very light shake.
  const fast = await page.evaluate(() => {
    const N = nightDrive, out = {};
    for (const speed of [26, 58]) {
      N.drive.speed = N.drive.cruise = speed; N.rider.height = 0;
      let most = 0;
      for (let i = 0; i < 60; i++) { N.drive.distance = 1500; N.drive.seconds += 1 / 60; if (i % 6 === 0) N.draw(0); most = Math.max(most, Math.abs(N.camera.position.x - N.car.group.position.x)); }
      out[speed] = { fov: N.camera.fov, most };
    }
    return out;
  });
  assert.equal(fast[26].fov, 60); assert.equal(fast[26].most, 0);
  assert.ok(fast[58].fov > 64 && fast[58].fov < 72 && fast[58].most > 0.001 && fast[58].most < 0.03, `wider view, very light shake: ${JSON.stringify(fast)}`);

  // 6. The jump. At every speed the car flies over the gap and never sinks into the road.
  const jumps = await page.evaluate(() => {
    const N = nightDrive, out = [];
    for (const cruise of [8, 26, 40, 58]) for (const fps of [15, 60, 144]) {
      N.drive.speed = N.drive.cruise = cruise; N.drive.distance = 1300; N.bridge.update(1300);
      const riders = [N.rider, ...N.police.cars.map((c) => c.rider)];
      riders.forEach((r) => Object.assign(r, { height: 0, up: 0, air: false, pitch: 0, squash: 0, squashSpeed: 0, landings: 0 }));
      const gap = N.bridge.centre;
      let high = 0, lowest = 9, overGap = 9, longest = 0, open = 0, tilt = 0;
      for (let t = 0; t < 60 && N.drive.distance < gap + 200; t += 1 / fps) {
        N.step(1 / fps);
        const metre = N.drive.distance, road = metre < gap + 40 ? N.bridge.road(metre) : { height: 0 };
        high = Math.max(high, N.rider.height); tilt = Math.max(tilt, Math.abs(N.rider.pitch));
        if (road) lowest = Math.min(lowest, N.rider.height - road.height); else { overGap = Math.min(overGap, N.rider.height); open = N.bridge.open; }
        if (N.rider.air) longest = Math.max(longest, metre - gap);
      }
      out.push({ cruise, fps, high: +high.toFixed(2), lowest: +lowest.toFixed(3), overGap: +overGap.toFixed(2), landedAt: +longest.toFixed(1), open, tilt: +tilt.toFixed(2), landings: riders.map((r) => r.landings), end: N.rider.height, back: +N.drive.speed.toFixed(1) });
    }
    return out;
  });
  for (const j of jumps) {
    const text = JSON.stringify(j);
    assert.ok(j.landings.every((n) => n === 1) && j.end === 0, `all three cars jump once and land: ${text}`);
    assert.ok(j.lowest > -0.03 && j.overGap > 1.9 && j.open === 1, `over the gap, never into the road: ${text}`);
    assert.ok(j.high > 2.5 && j.high < 6 && j.tilt < 0.25 && Math.abs(j.back - j.cruise) < 0.2, `a believable jump: ${text}`);
  }

  // 7. The road is really open over the canal, and there is a bridge every 960 m.
  const canal = await page.evaluate(() => {
    const N = nightDrive, out = [];
    for (const d of [300, 1300, 960 * 1000 + 300]) {
      N.drive.distance = d; N.draw(0);
      const z = N.bridge.group.position.z, spans = N.ground.road.filter((m) => m.visible).map((m) => [m.position.z - m.scale.z / 2, m.position.z + m.scale.z / 2]);
      const houses = Object.entries(N.street.kinds).filter(([k]) => /hotel|car_|palm|shadow/.test(k)).flatMap(([, k]) => { const a = k.mesh.instanceMatrix.array, l = []; for (let i = 0; i < a.length; i += 16) if (a[i + 15]) l.push(a[i + 14] + N.street.group.position.z); return l; });
      out.push({ place: Math.round((d - z - 420) * 100) / 100 % 960, z, hole: spans.every(([a, b]) => b <= z - 12 + 1e-3 || a >= z + 12 - 1e-3), free: Math.min(...houses.map((h) => Math.abs(h - z))) });
    }
    return out;
  });
  assert.ok(canal.every((c) => c.hole && c.free > 16 && c.place === 0), JSON.stringify(canal));

  // 8. Phone: helicopter and buttons fit. The speed buttons work.
  await page.setViewportSize({ width: 390, height: 700 });
  await page.waitForFunction(() => nightDrive.renderer.domElement.clientWidth === 390);
  const phone = await page.evaluate(() => {
    const N = nightDrive, before = N.drive.cruise; N.draw(0);
    const v = N.helicopter.group.position.clone().project(N.camera), r = document.getElementById('stats').getBoundingClientRect();
    document.getElementById('faster').click(); const up = N.drive.cruise; document.getElementById('slower').click();
    return { x: v.x, y: v.y, fits: r.left >= 0 && r.right <= 390 && r.top > 300, up: up !== before || before === 58, back: N.drive.cruise };
  });
  assert.ok(Math.abs(phone.x) < 0.85 && phone.y > 0.1 && phone.y < 0.95 && phone.fits && phone.up, `phone: ${JSON.stringify(phone)}`);

  assert.deepEqual(problems, []);
  console.log('All wet-road checks passed', JSON.stringify({ mirror, search, blur, fast, jump: jumps[4] }));
} finally {
  await browser?.close();
  server.kill();
}
