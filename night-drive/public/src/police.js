// Two police cars that chase you. Their red and blue lights fade slowly into each other.
import * as THREE from 'three';
import { createRider } from './bridge.js';
import { createCar } from './car.js';
import { surfaces } from './materials.js';

const FADE_SECONDS = 2.6; // red -> blue -> red. Slow on purpose: no fast flashing.
const PLACES = [ // side, distance behind you, and how each one drifts while chasing
  { x: -2.95, z: 2.3, swayX: 0.22, swayZ: 1.5, speed: 0.31, phase: 0 },
  { x: 3.35, z: 3.9, swayX: 0.16, swayZ: 1.2, speed: 0.23, phase: 2.1 },
];

export function createPolice(scene, model, shadow, heroX, bridge) {
  const red = new THREE.Color(surfaces.beacon_red.glow), blue = new THREE.Color(surfaces.beacon_blue.glow);
  const cars = PLACES.map((place) => {
    const car = createCar(model.clone(true), 0x14161c);
    const blob = new THREE.Mesh(shadow.geometry, shadow.material);
    blob.scale.set(2.45, 1, 5.4);
    blob.position.y = 0.012;
    blob.renderOrder = 1;
    car.group.add(blob);
    // The colored light that falls on the road, the hotels and your car.
    const light = new THREE.PointLight(0xffffff, 0, 32, 1.7);
    light.position.set(0, 2.3, -0.1);
    car.group.add(light);
    scene.add(car.group);
    return { ...car, blob, rider: createRider(bridge), light, place, level: { red: 0, blue: 0 } };
  });
  // Their headlights, as one wide beam from behind.
  const beam = new THREE.SpotLight(0xfff1d6, 0, 45, 0.62, 0.8, 1.7);
  beam.position.set(heroX, 1.4, 7.5);
  beam.target.position.set(heroX, 0.2, -12);
  scene.add(beam, beam.target);

  return {
    cars, beam,
    update(seconds, metres, strength, distance = 0, speed = 0, dt = 0) {
      cars.forEach((car, i) => {
        const { place, materials, level, light, group } = car;
        const t = seconds * place.speed * 2 * Math.PI * 0.35 + place.phase;
        group.position.set(heroX + place.x + Math.sin(t * 1.3) * place.swayX, car.rider.height, place.z + Math.sin(t) * place.swayZ);
        car.rider.update(distance - group.position.z, speed, dt);
        car.pose(car.rider, car.blob);
        group.rotation.y = -Math.cos(t * 1.3) * place.swayX * 0.06;
        car.update(metres);
        // A soft wave: when red goes down, blue comes up.
        level.red = 0.5 + 0.5 * Math.cos((seconds / FADE_SECONDS + i * 0.5) * 2 * Math.PI);
        level.blue = 1 - level.red;
        materials.beacon_red.emissiveIntensity = 0.06 + 0.94 * level.red;
        materials.beacon_blue.emissiveIntensity = 0.06 + 0.94 * level.blue;
        light.color.copy(red).multiplyScalar(level.red).add(new THREE.Color(blue.r, blue.g, blue.b).multiplyScalar(level.blue * 1.7));
        light.intensity = 55 * strength;
      });
      beam.intensity = 40 * strength;
    },
  };
}
