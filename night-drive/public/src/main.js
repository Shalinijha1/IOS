// Puts the scene together and runs it. Units are metres and seconds.
// The car stays near the centre and the world slides towards it. That way the
// numbers never get too big, and the road can go on forever.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createBeams } from './beams.js';
import { createBridge, createRider } from './bridge.js';
import { SKY_FILE, WRAP } from './config.js';
import { createCar } from './car.js';
import { createGround } from './ground.js';
import { createHelicopter } from './helicopter.js';
import { loadSurfaces, shared } from './materials.js';
import { loadModels } from './models.js';
import { createMirror } from './mirror.js';
import { MotionBlurPass } from './motion.js';
import { createPolice } from './police.js';
import { createSky } from './sky.js';
import { createStats } from './stats.js';
import { createStreet } from './street.js';
import { createSun } from './sun.js';
import { createTextures } from './textures.js';

const SPEED = 26; // metres per second, about 94 km/h
const SLOWEST = 8, FASTEST = 58; // 29 and 209 km/h
const JUMP_SPEED = 38; // on the way to the drawbridge the car is at least this fast
const CAR_X = 0.1; // the middle of the road: a police car on each side

const message = document.getElementById('message');
const fail = (text, err) => {
  message.textContent = text;
  message.hidden = false;
  throw err;
};

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
} catch (err) {
  fail('This browser could not start 3D graphics. Try the newest Chrome, Edge or Firefox.', err);
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.info.autoReset = false; // count the shadow and glow steps too

let models;
try {
  [models] = await Promise.all([loadModels(), loadSurfaces()]);
} catch (err) {
  fail('Some model files could not be loaded. Reload the page to try again.', err);
}

const scene = new THREE.Scene();
const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
const textures = createTextures(maxAnisotropy);
const ground = createGround(scene, textures);
const street = createStreet(scene, models, textures);
// Draw the ground last: whatever is hidden behind cars and buildings is then skipped.
for (const strip of ground.meshes) strip.renderOrder = 0.5;

const bridge = createBridge(scene, models);
const car = createCar(models.car_sports);
car.group.position.x = CAR_X;
const carShadow = new THREE.Mesh(street.shadow.geometry, street.shadow.material);
carShadow.scale.set(2.4, 1, 5.0);
carShadow.position.y = 0.012;
carShadow.renderOrder = 1;
car.group.add(carShadow);
scene.add(car.group);

// Headlights that shine on the road.
const headlights = new THREE.SpotLight(0xfff0d2, 0, 75, 0.5, 0.75, 1.6);
headlights.position.set(0, 0.95, -1.6);
headlights.target.position.set(0, 0, -24);
car.group.add(headlights, headlights.target);
const police = createPolice(scene, models.car_police, street.shadow, CAR_X, bridge);
const rider = createRider(bridge);
const helicopter = createHelicopter(scene, models.helicopter);
const beams = createBeams();
const mirror = createMirror(scene, beams);

const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 900);

// The picture is drawn in full brightness first. Then the glow is added, only around parts
// that give light, and at the end ACES tone mapping turns it into screen colors.
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, {
  type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
}));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.5, 1);
bloom.materialHighPassFilter.fragmentShader = /* glsl */ `
  uniform sampler2D tDiffuse; uniform float luminosityThreshold; uniform float smoothWidth; varying vec2 vUv;
  void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    float brightest = max(texel.r, max(texel.g, texel.b)); // so pure red and pure blue glow as well
    float pass = smoothstep(luminosityThreshold, luminosityThreshold * 1.6, brightest) * (texel.a < 0.0 ? max(-texel.a - 1.0, 0.0) : texel.a);
    gl_FragColor = vec4(min(texel.rgb, vec3(luminosityThreshold * 8.0)) * pass, pass);
  }`;
// The glow must not change the marks in the alpha channel.
Object.assign(bloom.blendMaterial, {
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
});
const picture = new RenderPass(scene, camera);
let depth = null;
const renderPicture = picture.render;
picture.render = function render(r, writeBuffer, readBuffer, ...rest) { // the scene, then the light in the air on top
  const auto = r.shadowMap.autoUpdate;
  r.shadowMap.autoUpdate = false; // the shadows were just made for the reflection
  renderPicture.call(this, r, writeBuffer, readBuffer, ...rest);
  r.shadowMap.autoUpdate = auto;
  depth = readBuffer.depthTexture;
  beams.draw(r, this.camera, readBuffer, depth);
};
composer.addPass(picture);
composer.addPass(bloom);
const output = new OutputPass();
// The glow mark has done its work. Only "keep this sharp" goes on to the motion blur.
// The sun can be too bright for the number format. Capped, it stays white instead of turning black.
output.material.fragmentShader = output.material.fragmentShader.replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = min(texture2D(tDiffuse, vUv), vec4(20000.0));').replace(/}\s*$/, 'gl_FragColor.a = clamp(-texture2D(tDiffuse, vUv).a, 0.0, 1.0);\n}');
composer.addPass(output);
const motion = new MotionBlurPass(); // the last effect
motion.source = () => depth;
composer.addPass(motion);

const sun = createSun(scene, renderer);
const sky = createSky(scene, renderer, sun, bloom);

const calmPlease = window.matchMedia('(prefers-reduced-motion: reduce)');
let viewHeight = 0, normalView = 60;
const between = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function followCar(dt) {
  const { x, z } = car.group.position;
  const fast = between(29, FASTEST, drive.speed);
  viewHeight += (rider.height - viewHeight) * (1 - Math.exp(-dt * 6)); // follows the jump softly
  camera.position.set(x, 3.7 + viewHeight * 0.8, z + 10.6);
  camera.lookAt(x, 2.0 + viewHeight * 0.85, z - 12);
  // At high speed: a slightly wider view and a very light shake (a few millimetres).
  const wide = normalView + 9 * fast;
  if (Math.abs(camera.fov - wide) > 1e-4) { camera.fov = wide; camera.updateProjectionMatrix(); }
  if (fast > 0 && !calmPlease.matches) {
    const t = drive.seconds, wave = (a, b, c) => (Math.sin(t * a) + Math.sin(t * b + 1.7) + Math.sin(t * c + 4.1)) / 3;
    camera.position.x += wave(31, 47, 23) * 0.016 * fast;
    camera.position.y += wave(37, 53, 29) * 0.022 * fast;
    camera.rotateZ(wave(27, 19, 41) * 0.0016 * fast);
  }
}

function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  normalView = camera.aspect < 1 ? 78 : 60; // a phone held upright needs a wider view
  camera.fov = normalView;
  camera.updateProjectionMatrix();
  mirror.setSize(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio());
}
window.addEventListener('resize', resize);
resize();

// cruise: the speed you choose. speed: how fast the car is right now.
const drive = { distance: 0, speed: SPEED, cruise: SPEED, seconds: 0 };
const stats = createStats(renderer, (on) => street.setInstanced(on));

// Draws one picture through any camera: shadows and reflection first, then the scene.
function view(eye) {
  mirror.draw(renderer, eye, [...ground.meshes, street.kinds.shadow.mesh], sky.time.exposure);
  shared.uCamWorld.value.copy(eye.matrixWorld);
  picture.camera = eye;
  composer.render();
  picture.camera = camera;
}

// dt = seconds since the picture before. 0 = a still picture, without motion blur.
let lastDistance = 0;
function draw(dt = 0) {
  street.update(drive.distance);
  bridge.update(drive.distance);
  ground.update(bridge.group.position.z);
  shared.uCanal.value = bridge.group.position.z;
  shared.uScroll.value = ((drive.distance % WRAP) + WRAP) % WRAP;
  followCar(dt);
  camera.updateMatrixWorld();
  sun.update(drive.distance);
  headlights.intensity = 260 * sky.time.beams;
  helicopter.update(drive.seconds, car.group.position, sky.time.beams);
  beams.update(drive.distance, { from: helicopter.lamp, to: helicopter.aim, strength: 0.62 * sky.time.beams }, shared.uLampColor.value);
  motion.remember(camera, drive.distance - lastDistance, dt);
  lastDistance = drive.distance;
  renderer.info.reset();
  view(camera);
}

// Speed: the arrow keys (or W and S), and the two buttons.
const speedText = document.getElementById('speed');
function changeSpeed(by) { drive.cruise = Math.min(FASTEST, Math.max(SLOWEST, drive.cruise + by)); }
document.getElementById('slower').addEventListener('click', () => changeSpeed(-5));
document.getElementById('faster').addEventListener('click', () => changeSpeed(5));
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const by = { arrowup: 2, w: 2, arrowdown: -2, s: -2 }[e.key.toLowerCase()];
  if (by) { changeSpeed(by); e.preventDefault(); }
});

// Moves everything on by dt seconds.
function step(dt) {
  const ahead = bridge.centre - drive.distance;
  const wanted = ahead > -50 && ahead < 190 ? Math.max(drive.cruise, JUMP_SPEED) : drive.cruise;
  drive.speed += Math.max(-9 * dt, Math.min(13 * dt, wanted - drive.speed));
  const metres = drive.speed * dt;
  drive.distance += metres;
  drive.seconds += dt;
  bridge.update(drive.distance);
  rider.update(drive.distance, drive.speed, dt);
  car.update(metres);
  car.pose(rider, carShadow);
  police.update(drive.seconds, metres, sky.time.beams, drive.distance, drive.speed, dt);
}

// The switch between night and sunset.
const timeButton = document.getElementById('time'), note = document.getElementById('note');
let switching = false;
async function switchTime() {
  if (switching) return;
  switching = true;
  const next = sky.time.name === 'night' ? 'sunset' : 'night';
  timeButton.textContent = next === 'sunset' ? 'Loading the sky…' : 'Switch to sunset';
  note.hidden = true;
  try {
    await sky.use(next);
  } catch (err) {
    console.info('Sunset sky:', err);
    note.textContent = `The sunset sky could not be loaded. The file public/sky/${SKY_FILE} is needed.`;
    note.hidden = false;
  }
  timeButton.textContent = sky.time.name === 'night' ? 'Switch to sunset' : 'Switch to night';
  switching = false;
}
timeButton.addEventListener('click', switchTime);
window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'n' && !e.repeat && !e.ctrlKey && !e.metaKey) switchTime(); });

document.body.prepend(renderer.domElement);
police.update(0, 0, 1);
draw();
message.hidden = true;
document.getElementById('stats').hidden = false;
let last = performance.now();

renderer.setAnimationLoop((now) => {
  // A long pause (a hidden tab) must not turn into one giant jump.
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  step(dt);
  draw(dt);
  const kmh = `${Math.round(drive.speed * 3.6)} km/h`;
  if (speedText.textContent !== kmh) speedText.textContent = kmh;
  stats.frame(now);
});

// Used by tests/check.js.
window.nightDrive = { THREE, drive, street, ground, car, camera, renderer, scene, stats, models, textures, maxAnisotropy, draw, view, step, bridge, rider, helicopter, beams, mirror, motion, sky, sun, police, bloom, composer, shared };
