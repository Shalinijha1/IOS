// Fills the street: palms, lights, parked cars, buildings and windows.
//
// Every kind of thing is ONE InstancedMesh: one model, drawn in many places in one go.
//
// How the street never ends: it is cut into blocks of 40 metres, and each block owns fixed
// places in every InstancedMesh. When a block falls behind the camera, its places are used
// again for a new block at the far end. A block's look depends only on its number, so the
// same place always looks the same, but the city does not loop.
import * as THREE from 'three';
import { BLOCK, BLOCK_COUNT, BLOCKS_BEHIND, LAMP_POST_X, LAMP_SPACING, SIDEWALK_TOP } from './config.js';
import { isBridge } from './bridge.js';
import { baked } from './materials.js';
import { bake, windowPlaces } from './models.js';

const WALL_COLORS = ['#e8a0a8', '#8fcfc4', '#f0dcae', '#e9b48c', '#a9c4e6', '#efe6da', '#c8a6d8', '#d98a7a'];
const TOWER_COLORS = ['#8b86a8', '#7d8fa8', '#a8929a', '#86a09c', '#9a90b4'];
const CAR_COLORS = ['#b9bfc6', '#1b1e24', '#eceae4', '#7a1420', '#17365e', '#2d5a4a', '#c98f2b', '#5b6470', '#a65a34', '#7fb0bd'];
const WINDOW_LIGHTS = ['#ffc680', '#ffd9a6', '#ffb060', '#ffe6c8', '#a8d4ff', '#ff9fb4'];
const HOTELS = ['hotel_velmare', 'hotel_orisol', 'hotel_lunetta', 'hotel_zefira'];
const TOWERS = ['tower_a', 'tower_b'];
const PARKED = ['car_sedan', 'car_hatch', 'car_suv'];
const REBASE = 4000;
const CASTING_BLOCKS = 8; // only the nearest blocks throw shadows

function randomFrom(seed) {
  let a = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// All copies of one thing.
class Kind {
  constructor(name, geometry, material, perBlock) {
    Object.assign(this, { name, geometry, material, perBlock, cursor: 0, singles: null });
    this.mesh = new THREE.InstancedMesh(geometry, material, perBlock * BLOCK_COUNT);
    this.mesh.name = name;
    this.mesh.frustumCulled = false; // it is spread over the whole street
    this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceMatrix.array.fill(0); // size 0 = not used
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(perBlock * BLOCK_COUNT * 3).fill(1), 3);
  }

  begin(slot) {
    this.first = slot * this.perBlock;
    this.cursor = 0;
  }

  add(matrix, color) {
    if (this.cursor >= this.perBlock) throw new Error(`Too many of ${this.name} in one block`);
    const i = this.first + this.cursor++;
    this.mesh.setMatrixAt(i, matrix);
    if (color) this.mesh.setColorAt(i, color);
  }

  end() {
    const { instanceMatrix, instanceColor } = this.mesh;
    instanceMatrix.array.fill(0, (this.first + this.cursor) * 16, (this.first + this.perBlock) * 16);
    // Send only this block's part to the graphics card.
    instanceMatrix.addUpdateRange(this.first * 16, this.perBlock * 16);
    instanceColor.addUpdateRange(this.first * 3, this.perBlock * 3);
    instanceMatrix.needsUpdate = instanceColor.needsUpdate = true;
    this.syncSingles(this.first, this.perBlock);
  }

  shift(z) {
    const { instanceMatrix } = this.mesh;
    for (let i = 14; i < instanceMatrix.array.length; i += 16) if (instanceMatrix.array[i + 1]) instanceMatrix.array[i] += z;
    instanceMatrix.clearUpdateRanges();
    instanceMatrix.needsUpdate = true;
    this.syncSingles(0, this.perBlock * BLOCK_COUNT);
  }

  // Copies of the nearest things that are only drawn into the shadow map.
  makeCaster() {
    const most = this.perBlock * CASTING_BLOCKS;
    const caster = this.caster = new THREE.InstancedMesh(this.geometry, this.material, most);
    let used = 0;
    caster.castShadow = true;
    caster.frustumCulled = false;
    caster.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    caster.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
    // Only the sun and the moon need the whole street. The searchlight sees just the cars.
    caster.onBeforeShadow = (r, o, c, shadowCamera) => { caster.count = shadowCamera.isOrthographicCamera ? used : 0; };
    caster.onBeforeRender = () => { caster.count = 0; }; // never in the picture itself
    this.updateCaster = (slots) => {
      used = 0;
      const from = this.mesh.instanceMatrix.array;
      for (const slot of slots) {
        for (let i = slot * this.perBlock; i < (slot + 1) * this.perBlock; i++) {
          if (from[i * 16 + 15]) caster.instanceMatrix.array.set(from.subarray(i * 16, i * 16 + 16), 16 * used++);
        }
      }
      caster.instanceMatrix.needsUpdate = true;
    };
    return caster;
  }

  get used() {
    let n = 0;
    for (let i = 15; i < this.mesh.instanceMatrix.array.length; i += 16) if (this.mesh.instanceMatrix.array[i]) n++;
    return n;
  }

  // Only for the comparison: the same things, but every one drawn separately.
  makeSingles(parent) {
    this.singles = Array.from({ length: this.perBlock * BLOCK_COUNT }, () => {
      const one = new THREE.InstancedMesh(this.geometry, this.material, 1);
      one.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
      one.frustumCulled = false;
      one.receiveShadow = true;
      one.matrixAutoUpdate = false;
      one.renderOrder = this.mesh.renderOrder;
      parent.add(one);
      return one;
    });
    this.syncSingles(0, this.singles.length);
  }

  syncSingles(first, count) {
    if (!this.singles) return;
    const m = this.mesh.instanceMatrix.array, c = this.mesh.instanceColor.array;
    for (let i = first; i < first + count; i++) {
      const one = this.singles[i];
      one.visible = m[i * 16 + 15] !== 0;
      one.instanceMatrix.array.set(m.subarray(i * 16, i * 16 + 16));
      one.instanceColor.array.set(c.subarray(i * 3, i * 3 + 3));
      one.instanceMatrix.needsUpdate = one.instanceColor.needsUpdate = true;
    }
  }
}

// Soft dark spot under each car, so it stands on the road instead of floating.
function shadowParts() {
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = (v) => Math.min(1, (1 - Math.abs((v + 0.5) / size * 2 - 1)) / 0.32);
      const a = edge(x) * edge(y);
      data[(y * size + x) * 4 + 3] = 215 * a * a * (3 - 2 * a);
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    // Darken the color, but leave the glow marker (alpha) alone.
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  material.onBeforeCompile = (shader) => { // gone before the haze begins
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= 1.0 - smoothstep(60.0, 160.0, 1.0 / gl_FragCoord.w);');
  };
  return { geometry, material };
}

export function createStreet(scene, models, textures) {
  const group = new THREE.Group();
  scene.add(group);

  const wallMaterial = baked({ wallMap: textures.plaster });
  const plainMaterial = baked();
  const leafMaterial = baked({ doubleSide: true });
  const carMaterial = baked({ clearcoat: true });
  const places = Object.fromEntries([...HOTELS, ...TOWERS].map((name) => [name, windowPlaces(models[name])]));
  const mostWindows = 2 * Math.max(...HOTELS.map((n) => places[n].length)) + 2 * Math.max(...TOWERS.map((n) => places[n].length));

  const kinds = {};
  const kind = (name, geometry, material, perBlock) => (kinds[name] = new Kind(name, geometry, material, perBlock));
  for (const name of HOTELS) kind(name, bake(models[name]), wallMaterial, 1);
  for (const name of TOWERS) kind(name, bake(models[name]), wallMaterial, 2);
  for (const name of PARKED) kind(name, bake(models[name]), carMaterial, 4);
  kind('car_police', bake(models.car_police), carMaterial, 1);
  kind('window', bake(models.window), plainMaterial, mostWindows);
  kind('palm', bake(models.palm), leafMaterial, 17);
  kind('street_light', bake(models.street_light), plainMaterial, 6);
  const shadow = shadowParts();
  kind('shadow', shadow.geometry, shadow.material, 13).mesh.renderOrder = 1;
  for (const k of Object.values(kinds)) group.add(k.mesh);
  const casters = [...HOTELS, ...PARKED, 'car_police', 'palm', 'street_light'].map((name) => kinds[name]);
  for (const k of casters) group.add(k.makeCaster());
  const singlesGroup = new THREE.Group();
  singlesGroup.visible = false;
  group.add(singlesGroup);

  const at = new THREE.Object3D();
  at.rotation.order = 'YXZ';
  const color = new THREE.Color();
  const local = new THREE.Matrix4(), matrix = new THREE.Matrix4();
  const spin = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0), spot = new THREE.Vector3(), stretch = new THREE.Vector3();

  function put(name, x, y, z, { turn = 0, tiltX = 0, tiltZ = 0, scale = [1, 1, 1], tint = null } = {}) {
    at.position.set(x, y, z);
    at.rotation.set(tiltX, turn, tiltZ);
    at.scale.set(...scale);
    at.updateMatrix();
    kinds[name].add(at.matrix, tint ? color.set(tint) : null);
    return at.matrix;
  }

  function building(name, x, z, scaleY, tint, litShare, random) {
    local.copy(put(name, x, 0.1, z, { turn: -Math.PI / 2, scale: [1, scaleY, 1], tint }));
    for (const [wx, wy, wz, w, h, side] of places[name]) {
      spin.setFromAxisAngle(yAxis, side ? -Math.PI / 2 : 0);
      matrix.compose(spot.set(wx, wy, wz), spin, stretch.set(w, h, 1)).premultiply(local);
      const lit = random() < litShare;
      color.set(lit ? WINDOW_LIGHTS[Math.floor(random() * WINDOW_LIGHTS.length)] : '#1c2430');
      color.multiplyScalar(lit ? 0.45 + random() * 1.25 : 0.02);
      kinds.window.add(matrix, color);
    }
  }

  // Hotels are dealt like cards, four at a time, so no hotel stands next to its twin.
  function hotelNumber(n) {
    const deal = (g) => {
      const cards = [...HOTELS], random = randomFrom(g * 7 + 3);
      for (let i = 3; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
      return cards;
    };
    const g = Math.floor(n / 4), cards = deal(g);
    if (cards[0] === deal(g - 1)[3]) [cards[0], cards[1]] = [cards[1], cards[0]];
    return cards[((n % 4) + 4) % 4];
  }

  let lastOrigin = null;
  let origin = 0; // road metre that is z = 0 inside the group
  const blocks = Array.from({ length: BLOCK_COUNT }, () => ({ index: null }));

  function fill(slot, index) {
    blocks[slot].index = index;
    const random = randomFrom(index);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const z0 = origin - index * BLOCK; // the block runs from here towards -z
    for (const k of Object.values(kinds)) k.begin(slot);

    const canal = isBridge(index); // here the drawbridge stands, and nothing else

    for (let i = 0; i < 2 && !canal; i++) {
      const n = index * 2 + i, z = z0 - 10 - i * 20;
      const wall = WALL_COLORS[(((n * 3 + Math.floor(randomFrom(Math.floor(n / 8))() * 8)) % 8) + 8) % 8];
      building(hotelNumber(n), -22.2, z, 1, wall, 0.66, random);
      building(pick(TOWERS), -46 - random() * 6, z + (random() - 0.5) * 3, 0.85 + random() * 0.55, pick(TOWER_COLORS), 0.45, random);
    }

    // Every palm gets its own height, thickness, direction and tilt.
    const palm = (x, y, z, smallest = 0.78) => {
      const tall = smallest + random() * 0.5, thick = 0.88 + random() * 0.28;
      put('palm', x, y - 0.05, z, {
        turn: random() * Math.PI * 2, tiltX: (random() - 0.5) * 0.17, tiltZ: (random() - 0.5) * 0.17, scale: [thick, tall, thick],
      });
    };
    for (let i = 0; i < 3 && !canal; i++) { // between the street lights
      const z = z0 - i * LAMP_SPACING;
      palm(-8.6, SIDEWALK_TOP, z - 0.6 + (random() - 0.5) * 2);
      palm(8.7, SIDEWALK_TOP, z - 0.6 + (random() - 0.5) * 2);
    }
    for (let i = 0; i < 4 && !canal; i++) palm(-13.1 + random() * 0.5, SIDEWALK_TOP, z0 - (i < 2 ? 0.6 : 20.6) - (i % 2) * 1.6, 0.6); // gaps between hotels
    for (let i = 0; i < 7 && !canal; i++) palm(13.5 + random() * 12, -0.1, z0 - (i + random()) * (BLOCK / 7), 0.7); // beach

    for (let i = 0; i < 3; i++) {
      if (canal && i === 1) continue; // it would stand in the water
      const z = z0 - (i + 0.5) * LAMP_SPACING;
      put('street_light', -LAMP_POST_X, SIDEWALK_TOP, z, { turn: -Math.PI / 2 }); // the arm points at the road
      put('street_light', LAMP_POST_X, SIDEWALK_TOP, z, { turn: Math.PI / 2 });
    }

    // Parked cars. On the right they face the way you drive, on the left the other way.
    const policeAt = index % 3 === 1 ? Math.floor(random() * 12) : -1;
    for (let i = 0; i < 12 && !canal; i++) {
      const right = i >= 6;
      if (i !== policeAt && random() < 0.16) continue; // a free place
      const x = (right ? 5.72 : -5.72) + (random() - 0.5) * 0.16;
      const z = z0 - ((i % 6) + 0.5) * (BLOCK / 6) + (random() - 0.5) * 0.7;
      const turn = (right ? 0 : Math.PI) + (random() - 0.5) * 0.035;
      if (i === policeAt) put('car_police', x, 0, z, { turn, tint: '#14161c' });
      else {
        let name = pick(PARKED);
        if (kinds[name].cursor >= 4) name = PARKED.find((p) => kinds[p].cursor < 4);
        put(name, x, 0, z, { turn, tint: pick(CAR_COLORS) });
      }
      put('shadow', x, 0.012, z, { turn, scale: [2.45, 1, 5.3] });
    }
    for (const k of Object.values(kinds)) k.end();
  }

  return {
    group, kinds, blocks,
    shadow,
    get origin() { return origin; },
    update(distance) {
      const first = Math.floor(distance / BLOCK) - BLOCKS_BEHIND;
      // Now and then move everything back towards zero, so the numbers stay small and exact.
      if (Math.abs(distance - origin) > REBASE) {
        const newOrigin = first * BLOCK;
        for (const k of Object.values(kinds)) k.shift(newOrigin - origin);
        origin = newOrigin;
      }
      const slotOf = (index) => ((index % BLOCK_COUNT) + BLOCK_COUNT) % BLOCK_COUNT;
      let changed = lastOrigin !== origin;
      lastOrigin = origin;
      for (let index = first; index < first + BLOCK_COUNT; index++) {
        if (blocks[slotOf(index)].index === index) continue;
        fill(slotOf(index), index);
        changed = true;
      }
      if (changed) {
        const near = Array.from({ length: CASTING_BLOCKS }, (_, i) => slotOf(first + i));
        for (const k of casters) k.updateCaster(near);
      }
      group.position.z = distance - origin;
    },
    // true = one draw call per kind. false = one draw call per thing, to compare.
    setInstanced(on) {
      if (!on && !kinds.palm.singles) for (const k of Object.values(kinds)) k.makeSingles(singlesGroup);
      singlesGroup.visible = !on;
      for (const k of Object.values(kinds)) k.mesh.visible = on;
    },
  };
}
