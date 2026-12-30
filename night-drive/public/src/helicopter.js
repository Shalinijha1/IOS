// The police helicopter: it flies above you and keeps its searchlight on your car.
import * as THREE from 'three';
import { useSingleMaterials } from './models.js';

export function createHelicopter(scene, model) {
  const materials = useSingleMaterials(model, 0xffffff, true);
  const parts = Object.fromEntries(['rotor_main', 'rotor_tail', 'searchlight'].map((name) => {
    const part = model.getObjectByName(name);
    if (!part) throw new Error(`The helicopter has no ${name}`);
    return [name, part];
  }));
  const group = new THREE.Group();
  group.add(model);
  model.scale.setScalar(1.15);
  scene.add(group);

  // The real light: it falls on the road and the car, and the car throws a shadow in it.
  const light = new THREE.SpotLight(0xe6eeff, 0, 70, 0.15, 1, 2);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 4;
  light.shadow.bias = -0.0006;
  light.shadow.normalBias = 0.03;
  light.shadow.radius = 3;
  scene.add(light, light.target);
  const lamp = new THREE.Vector3(), aim = new THREE.Vector3();

  return {
    group, light, materials, lamp, aim,
    update(seconds, car, strength) {
      const t = seconds;
      group.position.set(car.x + 5.6 + Math.sin(t * 0.37) * 1.3, 12.6 + Math.sin(t * 0.53) * 0.5 + car.y * 0.5, -25 + Math.sin(t * 0.29) * 1.6);
      group.rotation.set(-0.1 + Math.sin(t * 0.61) * 0.02, 0.16 + Math.sin(t * 0.23) * 0.1, -Math.cos(t * 0.37) * 0.07);
      parts.rotor_main.rotation.y = t * 21;
      parts.rotor_tail.rotation.x = t * 26;
      // The light follows the car with a small, slow wander, as if a person held it.
      aim.set(car.x + Math.sin(t * 0.83) * 0.35, car.y + 0.5, car.z + Math.sin(t * 0.67) * 0.5);
      parts.searchlight.rotation.set(0, 0, 0);
      group.updateMatrixWorld(true);
      parts.searchlight.lookAt(aim);
      parts.searchlight.rotateY(Math.PI); // its glass is on the -z side
      parts.searchlight.updateMatrixWorld(true);
      parts.searchlight.getWorldPosition(lamp);
      light.position.copy(lamp);
      light.target.position.copy(aim);
      light.intensity = 5200 * strength;
    },
  };
}
