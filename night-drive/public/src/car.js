// The car you follow. It faces -z (away from the camera).
import * as THREE from 'three';
import { useSingleMaterials } from './models.js';

export function createCar(model, paintColor = 0xd1121f) {
  const materials = useSingleMaterials(model, paintColor);
  model.traverse((part) => { if (part.isMesh) part.castShadow = part.receiveShadow = true; });
  const group = new THREE.Group();
  group.add(model);
  const wheels = ['FL', 'FR', 'RL', 'RR'].map((name) => {
    const wheel = model.getObjectByName(`wheel_${name}`);
    if (!wheel) throw new Error(`The car has no wheel ${name}`);
    return wheel;
  });
  const radius = wheels[0].position.y; // the hub is exactly one radius above the road

  return {
    group, model, wheels, radius, materials,
    // Turn the wheels by the distance driven in this frame.
    update(metres) {
      for (const wheel of wheels) wheel.rotation.x = (wheel.rotation.x - metres / radius) % (Math.PI * 2);
    },
  };
}
