// The drawbridge: where it stands, how far it is open, and how the cars jump over the gap.
import * as THREE from 'three';
import { BLOCK, BRIDGE_EVERY, BRIDGE_FIRST, CANAL_HALF } from './config.js';
import { baked } from './materials.js';
import { bake } from './models.js';

const ANGLE = 0.18; // how steep the two halves stand when open (about 10 degrees)
const ROLL_BACK = 4; // like a real rolling drawbridge, the halves also roll back while they open
const LEAF = 12;
const GRAVITY = 14; // a bit more than real, so the jump does not float
const AXLE = 1.35;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const isBridge = (index) => (((index - BRIDGE_FIRST) % BRIDGE_EVERY) + BRIDGE_EVERY) % BRIDGE_EVERY === 0;

export function createBridge(scene, models) {
  const material = baked();
  const make = (name, count) => {
    const mesh = new THREE.InstancedMesh(bake(models[name]), material, count);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  const base = make('bridge_base', 1), leaves = make('bridge_leaf', 2);
  base.setMatrixAt(0, new THREE.Matrix4());
  const group = new THREE.Group();
  group.add(base, leaves);
  scene.add(group);
  const part = new THREE.Object3D();
  part.rotation.order = 'YXZ';

  const bridge = {
    group, leaves, centre: 0, open: 0,
    // distance: the road metre your car is at.
    update(distance) {
      const first = (BRIDGE_FIRST + 0.5) * BLOCK, every = BRIDGE_EVERY * BLOCK;
      bridge.centre = first + Math.ceil((distance - 45 - first) / every) * every;
      const ahead = bridge.centre - distance;
      bridge.open = 1 - smooth(130, 330, ahead); // it opens while you come closer
      group.position.z = -ahead;
      for (const i of [0, 1]) {
        part.position.set(0, 0.012, (i ? -1 : 1) * (CANAL_HALF + ROLL_BACK * bridge.open));
        part.rotation.set(ANGLE * bridge.open, i * Math.PI, 0);
        part.updateMatrix();
        leaves.setMatrixAt(i, part.matrix);
      }
      leaves.instanceMatrix.needsUpdate = true;
    },
    // Height and steepness of the road at a road metre. null = nothing there, only the gap.
    // reach: how far the road is thought to go on past the edge (for the front wheels).
    road(metre, reach = 0) {
      const u = metre - bridge.centre, a = ANGLE * bridge.open;
      const root = CANAL_HALF + ROLL_BACK * bridge.open, tip = root - LEAF * Math.cos(a);
      const side = Math.abs(u);
      if (side >= root) return { height: 0, slope: 0 };
      if (side < tip - reach - 1e-6) return null;
      return { height: (root - side) * Math.tan(a), slope: -Math.sign(u) * Math.tan(a) };
    },
  };
  bridge.update(0);
  return bridge;
}

// Carries one car over the road: up the ramp, through the air, and down again.
export function createRider(bridge) {
  const rider = {
    height: 0, up: 0, pitch: 0, air: false, squash: 0, squashSpeed: 0, landings: 0,
    update(metre, speed, dt) {
      let left = Math.min(dt, 0.1);
      metre -= speed * left;
      while (left > 1e-6) { // small steps, so the edge of the bridge is never missed
        const step = Math.min(left, 1 / 120);
        left -= step;
        metre += speed * step;
        const road = bridge.road(metre);
        if (!rider.air) {
          if (road) rider.up = road.slope * speed;
          if (!road || rider.height + rider.up * step > road.height + 0.25) rider.air = true;
          if (road && !rider.air) rider.height = road.height;
          if (rider.air) rider.up = Math.min(Math.max(rider.up, 0), 8.5);
        }
        if (rider.air) {
          rider.up -= GRAVITY * step;
          rider.height += rider.up * step;
          if (road && rider.height <= road.height) {
            rider.height = road.height;
            rider.air = false;
            rider.squashSpeed = Math.min(1.1, Math.max(0, -rider.up) * 0.13); // the springs take the hit
            rider.landings++;
          }
        }
        let wanted;
        if (rider.air) wanted = Math.atan2(rider.up, Math.max(speed, 1)) * 0.55;
        else {
          const front = bridge.road(metre + AXLE, 3)?.height ?? rider.height, back = bridge.road(metre - AXLE, 3)?.height ?? rider.height;
          wanted = Math.atan2(front - back, 2 * AXLE);
          rider.height = Math.max(rider.height, (front + back) / 2);
        }
        rider.pitch += (wanted - rider.pitch) * (1 - Math.exp(-step * (rider.air ? 3 : 28)));
        rider.squashSpeed += (-rider.squash * 210 - rider.squashSpeed * 17) * step;
        rider.squash += rider.squashSpeed * step;
      }
    },
  };
  return rider;
}
