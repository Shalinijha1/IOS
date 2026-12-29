// The car: a made-up model, built only from boxes. It faces -z (away from the camera).
import * as THREE from 'three';

const box = new THREE.BoxGeometry(1, 1, 1);

export function createCar() {
  const group = new THREE.Group();

  const add = (material, [w, h, d], [x, y, z]) => {
    const mesh = new THREE.Mesh(box, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  const paint = new THREE.MeshLambertMaterial({ color: 0xe23b4e });
  const glass = new THREE.MeshLambertMaterial({ color: 0x1b2340 });
  const rubber = new THREE.MeshLambertMaterial({ color: 0x14141c });
  const tailLight = new THREE.MeshBasicMaterial({ color: 0xff5a4a });
  const headLight = new THREE.MeshBasicMaterial({ color: 0xfff2c4 });

  add(paint, [1.9, 0.55, 4.4], [0, 0.74, 0]); // body
  add(glass, [1.6, 0.45, 2.0], [0, 1.24, 0.25]); // cabin
  add(paint, [1.62, 0.08, 1.7], [0, 1.5, 0.25]); // roof

  const wheels = [];
  for (const side of [-1, 1]) {
    for (const z of [-1.4, 1.4]) wheels.push(add(rubber, [0.32, 0.6, 0.6], [side * 0.86, 0.36, z]));
    add(tailLight, [0.45, 0.16, 0.06], [side * 0.66, 0.82, 2.21]);
    add(headLight, [0.4, 0.16, 0.06], [side * 0.66, 0.78, -2.21]);
  }

  return {
    group,
    // Turn the wheels by the distance driven in this frame.
    update(metres) {
      for (const wheel of wheels) wheel.rotation.x = (wheel.rotation.x - metres / 0.36) % (Math.PI * 2);
    },
  };
}
