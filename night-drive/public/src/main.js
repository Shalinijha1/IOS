// Puts the scene together and runs it. Units are metres and seconds.
// The car stays near the centre and the world slides towards it. That way the
// numbers never get too big, and the road can go on forever.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SKY_FILE, WRAP } from './config.js';
import { createCar } from './car.js';
import { createGround } from './ground.js';
import { loadSurfaces, shared } from './materials.js';
import { loadModels } from './models.js';
import { createPolice } from './police.js';
import { createSky } from './sky.js';
import { createStats } from './stats.js';
import { createStreet } from './street.js';
import { createSun } from './sun.js';
import { createTextures } from './textures.js';

const SPEED = 26; // metres per second, about 94 km/h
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
for (const strip of Object.values(ground)) strip.renderOrder = 0.5;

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
const police = createPolice(scene, models.car_police, street.shadow, CAR_X);

const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 900);

// The picture is drawn in full brightness first. Then the glow is added, only around parts
// that give light, and at the end ACES tone mapping turns it into screen colors.
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.5, 1);
bloom.materialHighPassFilter.fragmentShader = /* glsl */ `
  uniform sampler2D tDiffuse; uniform float luminosityThreshold; uniform float smoothWidth; varying vec2 vUv;
  void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    float brightest = max(texel.r, max(texel.g, texel.b)); // so pure red and pure blue glow as well
    float pass = smoothstep(luminosityThreshold, luminosityThreshold * 1.6, brightest) * texel.a;
    gl_FragColor = vec4(min(texel.rgb, vec3(luminosityThreshold * 8.0)) * pass, pass);
  }`;
composer.addPass(new RenderPass(scene, camera));
composer.addPass(bloom);
const output = new OutputPass();
// The glow marker in the alpha channel has done its work: the screen picture is not see-through.
output.material.fragmentShader = output.material.fragmentShader.replace(/}\s*$/, 'gl_FragColor.a = 1.0;\n}');
composer.addPass(output);

const sun = createSun(scene, renderer);
const sky = createSky(scene, renderer, sun, bloom);

function followCar() {
  const { x, z } = car.group.position;
  camera.position.set(x, 3.7, z + 10.6);
  camera.lookAt(x, 2.0, z - 12);
}

function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = camera.aspect < 1 ? 78 : 60; // a phone held upright needs a wider view
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const drive = { distance: 0, speed: SPEED, seconds: 0 };
const stats = createStats(renderer, (on) => street.setInstanced(on));

function draw() {
  street.update(drive.distance);
  shared.uScroll.value = ((drive.distance % WRAP) + WRAP) % WRAP;
  followCar();
  camera.updateMatrixWorld();
  shared.uCamWorld.value.copy(camera.matrixWorld);
  sun.update(drive.distance);
  headlights.intensity = 260 * sky.time.beams;
  renderer.info.reset();
  composer.render();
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
  drive.distance += drive.speed * dt;
  drive.seconds += dt;
  car.update(drive.speed * dt);
  police.update(drive.seconds, drive.speed * dt, sky.time.beams);
  draw();
  stats.frame(now);
});

// Used by tests/check.js.
window.nightDrive = { THREE, drive, street, ground, car, camera, renderer, scene, stats, models, textures, maxAnisotropy, draw, sky, sun, police, bloom, composer, shared };
