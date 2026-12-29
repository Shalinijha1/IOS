// The road, the city, the palm trees and the ocean: all colored boxes.
//
// How the road never ends: the world is cut into blocks of BLOCK metres. Only the
// blocks near the car exist. When one falls behind the camera, it moves to the far
// end and is filled with new buildings and palms. A block's look depends only on its
// number, so the same place always looks the same, but the city does not loop.
import * as THREE from 'three';

const BLOCK = 40;
const BLOCK_COUNT = 16; // 640 m, which reaches past the point where the fog hides everything
const BLOCKS_BEHIND = 1;
const MAX_BOXES = 64; // per block

const BUILDING_COLORS = [0x5b4b8a, 0x3f5f9a, 0x8a4b78, 0x2f7a86, 0xa0605a, 0x4a4f7c, 0x7a5fa8];
const TRUNK = 0x7a5238;
const LEAF = 0x2f9a5c;
const PAINT = 0xe8e6d8;

const boxGeometry = new THREE.BoxGeometry(1, 1, 1);

// Small random number generator: the same seed always gives the same numbers.
function randomFrom(seed) {
  let a = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createBlock() {
  const mesh = new THREE.InstancedMesh(boxGeometry, new THREE.MeshLambertMaterial(), MAX_BOXES);
  const helper = new THREE.Object3D();
  const color = new THREE.Color();
  let count = 0;

  function add(hex, [w, h, d], [x, y, z], turn = 0, tilt = 0) {
    if (count >= MAX_BOXES) throw new Error('A block has too many boxes: raise MAX_BOXES');
    helper.position.set(x, y, z);
    helper.rotation.set(0, turn, tilt);
    helper.scale.set(w, h, d);
    helper.updateMatrix();
    mesh.setMatrixAt(count, helper.matrix);
    mesh.setColorAt(count, color.setHex(hex));
    count++;
  }

  function addPalm(x, z, random) {
    const height = 6.5 + random() * 2.5;
    const start = random() * Math.PI;
    add(TRUNK, [0.35, height, 0.35], [x, height / 2, z]);
    for (let i = 0; i < 6; i++) {
      const turn = start + (i / 6) * Math.PI * 2;
      // Each leaf starts at the top of the trunk and hangs down a little.
      add(LEAF, [2.6, 0.14, 0.6], [x + Math.cos(turn) * 1.2, height - 0.25, z - Math.sin(turn) * 1.2], turn, -0.35);
    }
  }

  return {
    mesh,
    index: null,
    fill(index) {
      this.index = index;
      count = 0;
      const random = randomFrom(index);
      const pick = (list) => list[Math.floor(random() * list.length)];

      // Lane lines. The middle one is solid and comes with the ground.
      for (const x of [-3.5, 3.5]) {
        for (let i = 0; i < 4; i++) add(PAINT, [0.14, 0.02, 4], [x, 0.01, -5 - i * 10]);
      }

      // Two rows of buildings on the city side; the back row is taller.
      for (let i = 0; i < 2; i++) {
        const z = -10 - i * 20;
        const near = { w: 12 + random() * 4, h: 9 + random() * 17, d: 14 + random() * 4 };
        add(pick(BUILDING_COLORS), [near.w, near.h, near.d], [-14 - near.w / 2, near.h / 2, z]);
        const far = { w: 16 + random() * 6, h: 24 + random() * 42, d: 13 + random() * 6 };
        add(pick(BUILDING_COLORS), [far.w, far.h, far.d], [-34 - far.w / 2, far.h / 2, z]);
      }

      // Palms along both sidewalks.
      for (const z of [-10, -30]) {
        addPalm(-9.2, z, random);
        addPalm(9.2, z - 10 + random() * 3, random);
      }

      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    },
  };
}

function addGround(scene) {
  const LENGTH = 1000;
  const strip = (hex, left, right, top) => {
    const mesh = new THREE.Mesh(boxGeometry, new THREE.MeshLambertMaterial({ color: hex }));
    mesh.scale.set(right - left, 1, LENGTH);
    mesh.position.set((left + right) / 2, top - 0.5, -LENGTH / 2 + 60);
    scene.add(mesh);
  };
  // These strips look the same everywhere, so they can stay still.
  strip(0x34364a, -7, 7, 0); // road
  strip(PAINT, -0.12, 0.12, 0.02); // solid middle line
  strip(0x77748c, -14, -7, 0.18); // city sidewalk
  strip(0x77748c, 7, 11.5, 0.18); // ocean sidewalk
  strip(0x2c2c44, -400, -14, 0.1); // ground under the city
  strip(0xc9ad84, 11.5, 27, -0.1); // beach
  strip(0x1c5c94, 27, 700, -0.3); // ocean
}

export function createWorld(scene) {
  addGround(scene);
  const blocks = Array.from({ length: BLOCK_COUNT }, () => {
    const block = createBlock();
    scene.add(block.mesh);
    return block;
  });

  return {
    blocks,
    update(distance) {
      const first = Math.floor(distance / BLOCK) - BLOCKS_BEHIND;
      for (let index = first; index < first + BLOCK_COUNT; index++) {
        const block = blocks[((index % BLOCK_COUNT) + BLOCK_COUNT) % BLOCK_COUNT];
        if (block.index !== index) block.fill(index);
        block.mesh.position.z = distance - index * BLOCK;
      }
    },
  };
}
