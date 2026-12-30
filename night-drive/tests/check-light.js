// Checks the light: night and sunset, sun position, shadows, glow, and the police lights.
// Uses the real sky file if it is there, and otherwise a simple made-up one.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const skyFolder = path.join(here, '..', 'public', 'sky');
const realSky = existsSync(skyFolder) && readdirSync(skyFolder).some((f) => f.endsWith('.hdr'));

function madeUpSky() { // a plain sunset with the sun 9 degrees above the horizon
  const w = 1024, h = 512, up = 9 * Math.PI / 180, sun = [Math.cos(1) * Math.cos(up), Math.sin(up), Math.sin(1) * Math.cos(up)];
  const body = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = (0.5 - (y + 0.5) / h) * Math.PI, a = ((x + 0.5) / w - 0.5) * 2 * Math.PI;
    const deg = Math.acos(Math.min(1, Math.cos(a) * Math.cos(e) * sun[0] + Math.sin(e) * sun[1] + Math.sin(a) * Math.cos(e) * sun[2])) * 180 / Math.PI;
    const g = Math.exp(-deg / 18);
    const c = deg < 0.6 ? [900, 600, 300] : e > 0 ? [0.4 + 1.6 * g, 0.3 + 0.8 * g, 0.3 + 0.25 * g] : [0.06, 0.07, 0.1];
    const exp = Math.floor(Math.log2(Math.max(...c))) + 1;
    c.forEach((v, i) => { body[(y * w + x) * 4 + i] = Math.min(255, v * 256 / 2 ** exp); });
    body[(y * w + x) * 4 + 3] = exp + 128;
  }
  return Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`), body]);
}

const server = spawn(process.execPath, [path.join(here, '..', 'start.js'), '--no-open']);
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
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|404/.test(m.text() + m.location().url)) problems.push(m.text()); });
  let answer = 'missing';
  await page.route('**/sky/*.hdr', (route) => {
    if (answer === 'missing') return route.fulfill({ status: 404, body: '' });
    return realSky ? route.continue() : route.fulfill({ body: madeUpSky() });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.nightDrive, null, { timeout: 30000 }).catch(() => { throw new Error(`The scene did not start. ${problems.join(' | ')}`); });
  await page.evaluate(() => {
    const N = nightDrive;
    N.renderer.setAnimationLoop(null);
    const gl = N.renderer.getContext();
    window.grab = () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return { p, w, h }; };
    window.differ = (a, b) => { let sum = 0, most = 0; for (let i = 0; i < a.p.length; i++) { const d = Math.abs(a.p[i] - b.p[i]); sum += d; most = Math.max(most, d); } return { mean: sum / a.p.length, most }; };
    window.look = (camera) => { N.shared.uCamWorld.value.copy(camera.matrixWorld); N.composer.passes[0].camera = camera; N.composer.render(); const g = grab(); N.composer.passes[0].camera = N.camera; return g; };
  });

  // 1. It starts at night, and only parts that give light can glow.
  assert.equal(await page.evaluate(() => nightDrive.sky.time.name), 'night');
  const glow = await page.evaluate(() => {
    const N = nightDrive, strength = N.bloom.strength, keep = N.shared.uGlow.value;
    const take = (g, s) => { N.shared.uGlow.value = g; N.bloom.strength = s; N.draw(); return grab(); };
    const out = { lit: differ(take(1, strength), take(1, 0)), unlit: differ(take(0, strength), take(0, 0)) };
    N.shared.uGlow.value = keep; N.bloom.strength = strength;
    return out;
  });
  assert.ok(glow.lit.mean > 0.5, 'lights glow');
  assert.ok(glow.unlit.most <= 1, `nothing else glows: ${JSON.stringify(glow)}`);

  // 2. The police lights fade slowly, and the police stay clear of your car.
  const police = await page.evaluate(() => {
    const { police: p, car, THREE } = nightDrive;
    let last = null, step = 0, turns = 0, up = null, closest = 99;
    for (let t = 0; t < 60; t += 1 / 60) {
      p.update(t, 0, 1);
      const now = p.cars[0].materials.beacon_red.emissiveIntensity;
      if (last !== null) { step = Math.max(step, Math.abs(now - last)); const rising = now > last; if (up !== null && rising !== up) turns++; up = rising; }
      last = now;
      for (const c of p.cars) closest = Math.min(closest, Math.abs(c.group.position.x - car.group.position.x));
    }
    return { cars: p.cars.length, step, perSecond: turns / 2 / 60, closest };
  });
  assert.equal(police.cars, 2);
  assert.ok(police.step < 0.03 && police.perSecond < 0.6, `slow, smooth fading: ${JSON.stringify(police)}`);
  assert.ok(police.closest > 2.3, 'the police cars never touch your car');

  // 3. Without the sky file, the night simply stays and a note explains it.
  await page.evaluate(() => document.getElementById('time').click());
  await page.waitForSelector('#note:not([hidden])');
  assert.equal(await page.evaluate(() => nightDrive.sky.time.name), 'night');

  // 4. Sunset: the light comes from exactly where the sun is, low, and the sky is not blown out.
  answer = 'there';
  await page.evaluate(() => document.getElementById('time').click());
  await page.waitForFunction(() => nightDrive.sky.time.name === 'sunset', null, { timeout: 30000 });
  const sunset = await page.evaluate(() => {
    const N = nightDrive, { THREE, scene } = N, hidden = scene.children.filter((o) => o.visible && !o.isLight);
    N.draw();
    hidden.forEach((o) => { o.visible = false; });
    const c = new THREE.PerspectiveCamera(14, 480 / 270, 0.1, 900);
    c.lookAt(N.sun.direction); c.updateMatrixWorld();
    const exposure = N.renderer.toneMappingExposure, strength = N.bloom.strength;
    N.bloom.strength = 0; N.renderer.toneMappingExposure = exposure * 0.02; // dark glasses: only the sun is left
    const g = look(c);
    let top = 0, sx = 0, sy = 0, n = 0;
    for (let i = 0; i < g.p.length; i += 4) top = Math.max(top, g.p[i] + g.p[i + 1] + g.p[i + 2]);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const i = (y * g.w + x) * 4; if (g.p[i] + g.p[i + 1] + g.p[i + 2] > top * 0.8) { sx += x; sy += y; n++; } }
    const off = Math.hypot(sx / n - g.w / 2, sy / n - g.h / 2) * 14 / g.h;
    N.renderer.toneMappingExposure = exposure; N.bloom.strength = strength;
    const view = look(N.camera);
    let white = 0, sky = 0;
    for (let y = Math.floor(view.h / 2) + 4; y < view.h; y++) for (let x = 0; x < view.w; x++) { const i = (y * view.w + x) * 4; sky++; if (Math.min(view.p[i], view.p[i + 1], view.p[i + 2]) > 249) white++; }
    hidden.forEach((o) => { o.visible = true; });
    const L = N.sun.light.position.clone().sub(N.sun.light.target.position).normalize();
    return { off, white: white / sky, height: Math.asin(N.sun.direction.y) * 180 / Math.PI, same: L.dot(N.sun.direction), tone: N.renderer.toneMapping === THREE.ACESFilmicToneMapping, env: Boolean(scene.environment), exposure };
  });
  assert.ok(sunset.off < 1, `the light points at the sun: ${JSON.stringify(sunset)}`);
  assert.ok(sunset.same > 0.99999 && sunset.tone && sunset.env);
  assert.ok(sunset.height > 1 && sunset.height < 25, `the sun is low (${sunset.height})`);
  assert.ok(sunset.white < 0.04, `the sky is not blown out (${sunset.white})`);

  // 5. Shadows reach across the whole road and stay still while the street slides by.
  const shadows = await page.evaluate(() => {
    const N = nightDrive, { THREE } = N, keep = [N.car.group, ...N.police.cars.map((c) => c.group), N.police.beam];
    keep.forEach((o) => { o.visible = false; });
    const c = new THREE.OrthographicCamera(-6.8, 6.8, 5, -5, 0.1, 60);
    // Without the reflection: it is made for the normal camera, not for this one from above.
    const black = new THREE.DataTexture(new Uint8Array(4), 1, 1); black.needsUpdate = true;
    const at = (d) => { N.drive.distance = d; N.draw(); N.shared.tMirror.value = black; c.position.set(0, 6, -30 + d - 700); c.rotation.x = -Math.PI / 2; c.updateMatrixWorld(); return look(c); };
    const on = at(700); N.sun.light.castShadow = false; const off = at(700); N.sun.light.castShadow = true;
    const columns = new Set();
    for (let y = 0; y < on.h; y++) for (let x = 0; x < on.w; x++) { const i = (y * on.w + x) * 4; if (off.p[i] - on.p[i] > 8) columns.add(Math.floor(x / on.w * 20)); }
    let flicker = 0;
    for (const d of [700.013, 700.031, 700.077]) flicker = Math.max(flicker, differ(on, at(d)).mean);
    keep.forEach((o) => { o.visible = true; });
    return { across: columns.size / 20, strength: differ(on, off).mean, flicker };
  });
  assert.ok(shadows.across > 0.9, `shadows cross the road: ${JSON.stringify(shadows)}`);
  assert.ok(shadows.flicker < shadows.strength * 0.12, `shadows do not flicker: ${JSON.stringify(shadows)}`);

  // 6. And back to night.
  await page.evaluate(() => document.getElementById('time').click());
  await page.waitForFunction(() => nightDrive.sky.time.name === 'night');
  assert.deepEqual(problems, []);
  console.log('All light checks passed', JSON.stringify({ sky: realSky ? 'real' : 'made up', glow, police, sunset, shadows }));
} finally {
  await browser?.close();
  server.kill();
}
