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
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon/.test(m.text() + m.location().url)) problems.push(`${m.text()} ${m.location().url}`); });
  await page.goto(url);
  await page.waitForFunction(() => window.nightDrive?.drive.distance > 5, null, { timeout: 15000 })
    .catch((e) => { throw new Error(`The scene did not start. ${problems.join(' | ') || e.message}`); });

  const look = () => page.evaluate(() => {
    const { drive, world, car, camera } = window.nightDrive;
    const z = world.blocks.map((b) => b.mesh.position.z).sort((a, b) => a - b);
    return { distance: drive.distance, z, behind: camera.position.z - car.group.position.z, sameX: camera.position.x === car.group.position.x };
  });

  // The road has no gaps and covers the view, at the start and very far away.
  for (const [name, distance] of [['start', null], ['1km', 1000], ['1000km', 1e6], ['100000km', 1e8]]) {
    if (distance) await page.evaluate((d) => { window.nightDrive.drive.distance = d; }, distance);
    await page.waitForTimeout(500);
    const s = await look();
    if (distance) assert.ok(s.distance > distance, 'the car keeps driving');
    for (let i = 1; i < s.z.length; i++) assert.ok(Math.abs(s.z[i] - s.z[i - 1] - 40) < 1e-3, 'no gaps between blocks');
    assert.ok(s.z.at(-1) >= 40 && s.z[0] - 40 < -520, 'blocks reach from behind the car into the fog');
    assert.ok(s.behind > 5 && s.sameX, 'the camera is behind the car');
    if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) });
  }

  // Phone shape.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.nightDrive.renderer.domElement.clientWidth), 390);
  if (shots) await page.screenshot({ path: path.join(shots, 'phone.png') });

  assert.deepEqual(problems, []);
  console.log('All checks passed');
} finally {
  await browser?.close();
  server.kill();
}
