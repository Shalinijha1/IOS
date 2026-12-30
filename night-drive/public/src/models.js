// Loads the GLB models that blender/build_models.py made.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { single, surfaces } from './materials.js';

export const MODEL_NAMES = [
  'car_sports', 'car_sedan', 'car_hatch', 'car_suv', 'car_police',
  'hotel_velmare', 'hotel_orisol', 'hotel_lunetta', 'hotel_zefira', 'tower_a', 'tower_b',
  'window', 'palm', 'street_light', 'helicopter', 'bridge_leaf', 'bridge_base',
];

export async function loadModels() {
  const loader = new GLTFLoader();
  const loaded = await Promise.all(MODEL_NAMES.map((name) => loader.loadAsync(`./models/${name}.glb`)));
  return Object.fromEntries(loaded.map((gltf, i) => [MODEL_NAMES[i], gltf.scene]));
}

// The car you follow keeps its separate parts, so the wheels can turn.
export function useSingleMaterials(model, paintColor, sharp = false) {
  const made = {};
  model.traverse((part) => {
    if (!part.isMesh) return;
    const { name } = part.material;
    if (!made[name]) {
      made[name] = single(name, sharp);
      if (surfaces[name].tint) made[name].color.set(paintColor);
    }
    part.material = made[name];
  });
  return made;
}

// Turns a whole model into one geometry, with the material values stored in its points.
export function bake(model, skip = () => false) {
  model.updateMatrixWorld(true);
  const pieces = [];
  const color = new THREE.Color();
  model.traverse((part) => {
    if (!part.isMesh || skip(part)) return;
    const s = surfaces[part.material.name];
    if (!s) throw new Error(`Unknown material in a model: ${part.material.name}`);
    const from = part.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', from.attributes.position.clone());
    g.setAttribute('normal', from.attributes.normal.clone());
    g.setIndex(from.index.clone());
    g.applyMatrix4(part.matrixWorld);
    const n = g.attributes.position.count;
    const fill = (values) => {
      const list = new Float32Array(n * values.length);
      for (let i = 0; i < n; i++) list.set(values, i * values.length);
      return new THREE.BufferAttribute(list, values.length);
    };
    color.set(s.color);
    g.setAttribute('aBase', fill([color.r, color.g, color.b, s.tint ? 1 : 0]));
    g.setAttribute('aSurface', fill([s.roughness, s.metalness, s.clearcoat ?? 0, s.wall ? 1 : 0]));
    color.set(s.glow ?? '#000000').multiplyScalar(s.glow ? s.glowStrength : 0);
    g.setAttribute('aGlow', fill([color.r, color.g, color.b, /^(neon|sign)_/.test(part.material.name) ? 1 : 0]));
    pieces.push(g);
  });
  return mergeGeometries(pieces);
}

// The places for windows that the Blender script wrote into a building.
export function windowPlaces(model) {
  let places = [];
  model.traverse((part) => { if (part.userData.windows) places = JSON.parse(part.userData.windows); });
  return places;
}
