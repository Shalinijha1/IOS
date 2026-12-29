// Puts the scene together and runs it. Units are metres and seconds.
// The car stays near the centre and the world slides towards it. That way the
// numbers never get too big, and the road can go on forever.
import * as THREE from 'three';
import { WRAP } from './config.js';
import { createCar } from './car.js';
import { createGround } from './ground.js';
import { loadSurfaces, shared } from './materials.js';
import { loadModels } from './models.js';
import { createNight } from './night.js';
import { createStats } from './stats.js';
import { createStreet } from './street.js';
import { createTextures } from './textures.js';

const SPEED = 26; // metres per second, about 94 km/h
const CAR_X = 1.75; // middle of the car's lane

const message = document.getElementById('message');
const fail = (text, err) => {
  message.textContent = text;
  message.hidden = false;
  throw err;
};

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  fail('This browser could not start 3D graphics. Try the newest Chrome, Edge or Firefox.', err);
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

let models;
try {
  [models] = await Promise.all([loadModels(), loadSurfaces()]);
} catch (err) {
  fail('Some model files could not be loaded. Reload the page to try again.', err);
}

const scene = new THREE.Scene();
createNight(scene, renderer);
const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
const textures = createTextures(maxAnisotropy);
const ground = createGround(scene, textures);
const street = createStreet(scene, models, textures);
// Draw the ground last: whatever is hidden behind cars and buildings is then skipped.
for (const strip of Object.values(ground)) strip.renderOrder = 0.5;

const car = createCar(models.car_sports);
car.group.position.x = CAR_X;
const carShadow = new THREE.Mesh(street.shadow.geometry, street.shadow.material);
carShadow.scale.set(2.5, 1, 5.1);
carShadow.position.y = 0.012;
carShadow.renderOrder = 1;
car.group.add(carShadow);
scene.add(car.group);

const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 900);

function followCar() {
  const { x, z } = car.group.position;
  camera.position.set(x, 3.1, z + 8);
  camera.lookAt(x, 1.75, z - 12);
}

function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const drive = { distance: 0, speed: SPEED };
const stats = createStats(renderer, (on) => street.setInstanced(on));

function draw() {
  street.update(drive.distance);
  shared.uScroll.value = ((drive.distance % WRAP) + WRAP) % WRAP;
  followCar();
  camera.updateMatrixWorld();
  shared.uCamWorld.value.copy(camera.matrixWorld);
  renderer.render(scene, camera);
}

document.body.prepend(renderer.domElement);
draw();
message.hidden = true;
document.getElementById('stats').hidden = false;
let last = performance.now();

renderer.setAnimationLoop((now) => {
  // A long pause (a hidden tab) must not turn into one giant jump.
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  drive.distance += drive.speed * dt;
  car.update(drive.speed * dt);
  draw();
  stats.frame(now);
});

// Used by tests/check.js.
window.nightDrive = { THREE, drive, street, ground, car, camera, renderer, scene, stats, models, textures, maxAnisotropy, draw };
