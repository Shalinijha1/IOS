// The sun (or moon) light and its shadows. The shadow area always covers the street around
// the car, so the shadows are sharp where you look.
import * as THREE from 'three';
import { SHADOW_REACH } from './config.js';

export function createSun(scene, renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const light = new THREE.DirectionalLight(0xffffff, 1);
  const { shadow } = light, camera = shadow.camera;
  light.castShadow = true;
  const biggest = Math.min(4096, renderer.capabilities.maxTextureSize);
  shadow.mapSize.set(biggest, biggest / 2);
  shadow.radius = 2.6; // soft edges
  shadow.bias = -0.00008; // these two stop surfaces from shading themselves in stripes
  shadow.normalBias = 0.045;
  scene.add(light, light.target);

  const direction = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), centre = new THREE.Vector3();
  let depth = 0;
  const remainder = (a, b) => a - Math.floor(a / b) * b;

  return {
    light, direction,
    setDirection(to) {
      direction.copy(to);
      right.set(0, 1, 0).cross(direction).normalize();
      up.copy(direction).cross(right);
      // Measure the part of the street that needs shadows, as seen from the sun.
      const low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9], p = new THREE.Vector3();
      for (const x of [-17, 32]) for (const y of [0, 13]) for (const z of [-SHADOW_REACH, 14]) {
        p.set(x, y, z);
        [p.dot(right), p.dot(up), p.dot(direction)].forEach((v, i) => { low[i] = Math.min(low[i], v); high[i] = Math.max(high[i], v); });
      }
      centre.copy(right).multiplyScalar((low[0] + high[0]) / 2).addScaledVector(up, (low[1] + high[1]) / 2);
      camera.right = (high[0] - low[0]) / 2; camera.left = -camera.right;
      camera.top = (high[1] - low[1]) / 2; camera.bottom = -camera.top;
      depth = high[2] + 150; // things outside the area, on the side of the sun, throw shadows into it
      camera.near = 1;
      camera.far = depth - low[2] + 5;
      camera.updateProjectionMatrix();
    },
    // The street slides under the light. Moving the light in whole shadow pixels along with
    // the street keeps every shadow edge still, so nothing flickers while driving.
    update(distance) {
      const px = (camera.right - camera.left) / shadow.mapSize.x, py = (camera.top - camera.bottom) / shadow.mapSize.y;
      light.target.position.copy(centre)
        .addScaledVector(right, remainder(distance * right.z, px))
        .addScaledVector(up, remainder(distance * up.z, py));
      light.position.copy(light.target.position).addScaledVector(direction, depth);
      light.target.updateMatrixWorld();
      light.updateMatrixWorld();
    },
  };
}
