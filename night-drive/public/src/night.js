// Night sky color, soft light, moonlight, and the picture that shiny things reflect.
import * as THREE from 'three';

export const NIGHT = 0x10142e;

export function createNight(scene, renderer) {
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.Fog(NIGHT, 110, 740);
  scene.add(new THREE.HemisphereLight(0x7f92e6, 0x3a2c3c, 0.75));
  const moon = new THREE.DirectionalLight(0xb9ccff, 0.75);
  moon.position.set(60, 70, 50);
  scene.add(moon);

  // A tiny night street. It is never shown; it is only photographed once for reflections.
  const small = new THREE.Scene();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const glow = (color, strength, size, place) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.set(color).multiplyScalar(strength);
    const mesh = new THREE.Mesh(box, material);
    mesh.scale.set(...size);
    mesh.position.set(...place);
    small.add(mesh);
  };
  small.background = new THREE.Color(0x0b0f26);
  glow('#2c2540', 1, [300, 8, 300], [0, -8, 0]); // ground
  glow('#4a3a78', 0.9, [2, 9, 260], [130, 2, 0]); // glow over the ocean
  for (let i = -5; i <= 5; i++) { // hotels with lit windows
    glow(['#5a3448', '#27504e', '#5e4c30'][Math.abs(i) % 3], 0.8, [4, 14, 11], [-22, 4, i * 14]);
    glow('#ffb868', 3, [0.5, 1.4, 6], [-19.6, 2 + (Math.abs(i) % 3) * 3, i * 14]);
    glow(i % 2 ? '#ff3f8e' : '#27e6e0', 3.5, [0.4, 0.5, 9], [-19.5, 0.5, i * 14 + 3]);
  }
  for (let i = -5; i <= 5; i++) for (const x of [-5.6, 5.6]) glow('#ffc98a', 26, [0.7, 0.3, 1.6], [x, 7, i * 13.3 + 4]);
  const maker = new THREE.PMREMGenerator(renderer);
  scene.environment = maker.fromScene(small, 0.012).texture;
  scene.environmentIntensity = 0.75;
  maker.dispose();
  box.dispose();
}
