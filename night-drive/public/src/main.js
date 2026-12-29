// Puts the scene together and runs it. Units are metres and seconds.
// The car stays near the centre and the world slides towards it. That way the
// numbers never get too big, and the road can go on forever.
import * as THREE from 'three';
import { createCar } from './car.js';
import { createWorld } from './world.js';

const NIGHT = 0x141a3c;
const SPEED = 26; // metres per second, about 94 km/h
const CAR_X = 1.75; // middle of the car's lane

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (err) {
  document.getElementById('message').hidden = false;
  throw err;
}
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(NIGHT);
scene.fog = new THREE.Fog(NIGHT, 90, 520);

// Soft night light from all around, plus moonlight from behind, over the ocean.
scene.add(new THREE.HemisphereLight(0x8fa4ff, 0x2a2440, 1.7));
const moon = new THREE.DirectionalLight(0xcfdcff, 1.9);
moon.position.set(60, 70, 50);
scene.add(moon);

const world = createWorld(scene);
const car = createCar();
car.group.position.x = CAR_X;
scene.add(car.group);

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);

function followCar() {
  const { x, z } = car.group.position;
  camera.position.set(x, 3.4, z + 8.5);
  camera.lookAt(x, 1.7, z - 12);
}

function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const drive = { distance: 0, speed: SPEED };
let last = performance.now();

renderer.setAnimationLoop((now) => {
  // A long pause (a hidden tab) must not turn into one giant jump.
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  drive.distance += drive.speed * dt;
  world.update(drive.distance);
  car.update(drive.speed * dt);
  followCar();
  renderer.render(scene, camera);
});

// Used by tests/check.js.
window.nightDrive = { drive, world, car, camera, renderer };
