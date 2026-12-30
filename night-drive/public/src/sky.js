// The two times of day.
//  night:  dark sky, moonlight, and a small made-up street for reflections.
//  sunset: an HDRI photo of a real sky. It is the background, it lights the scene, and it
//          shows in the car paint. The sun light goes exactly where the sun is in the photo.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { SKY_FILE } from './config.js';
import { shared } from './materials.js';

const NIGHT = new THREE.Color(0x171c40);
const SUN_SIDE = THREE.MathUtils.degToRad(33); // the sun stands this far to the right of the road, over the ocean
const LAMP = new THREE.Color(0xffcb94);

function hazeTexture(data, width, height) {
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  map.wrapS = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
const half = THREE.DataUtils.toHalfFloat, full = THREE.DataUtils.fromHalfFloat;

function makeNight(renderer) {
  const small = new THREE.Scene(); // never shown, only photographed once for reflections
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
  const environment = maker.fromScene(small, 0.012).texture;
  maker.dispose();
  box.dispose();
  return {
    name: 'night', background: NIGHT, environment, environmentIntensity: 0.42, turn: 0,
    haze: hazeTexture(new Uint16Array([half(NIGHT.r), half(NIGHT.g), half(NIGHT.b), half(1)]), 1, 1),
    exposure: 1.05, soft: 0.34,
    direction: new THREE.Vector3(60, 36, 46).normalize(), lightColor: new THREE.Color(0xa9c0ff), light: 0.8,
    lamps: 185, beams: 1, glow: 1, bloom: { strength: 0.36, radius: 0.5, threshold: 1.0 },
  };
}

// Finds the sun in the photo, and a brightness that keeps the sky from turning white.
export function readSky(data, width, height) {
  const light = (i) => 0.2126 * full(data[i]) + 0.7152 * full(data[i + 1]) + 0.0722 * full(data[i + 2]);
  const horizon = height >> 1;
  let brightest = 0;
  for (let i = 0; i < horizon * width * 4; i += 4) brightest = Math.max(brightest, light(i));
  const way = (x, y, out) => {
    const a = ((x + 0.5) / width - 0.5) * 2 * Math.PI, e = (0.5 - (y + 0.5) / height) * Math.PI;
    return out.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
  };
  const v = new THREE.Vector3(), sum = new THREE.Vector3(), sun = new THREE.Vector3();
  let best = -1;
  // The brightest pixel first, then the middle of everything very bright close to it.
  for (let i = 0, k = 0; i < horizon * width * 4; i += 4, k++) if (light(i) > best) { best = light(i); way(k % width, Math.floor(k / width), sun); }
  for (let y = 0; y < horizon; y++) {
    for (let x = 0; x < width; x++) {
      const l = light((y * width + x) * 4);
      if (l < brightest * 0.5 || way(x, y, v).dot(sun) < 0.995) continue;
      sum.addScaledVector(v, l * Math.cos((0.5 - (y + 0.5) / height) * Math.PI));
    }
  }
  sun.copy(sum).normalize();

  // Brightness of the sky without the sun itself, counted fairly (a pixel high up covers less).
  const values = [], color = new THREE.Color(0, 0, 0);
  const step = Math.max(1, Math.floor(width / 512));
  for (let y = 0; y < horizon; y += step) {
    const weight = Math.cos((0.5 - (y + 0.5) / height) * Math.PI);
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4, near = way(x, y, v).dot(sun);
      if (near > 0.985 && near < 0.9985) color.add(new THREE.Color(full(data[i]), full(data[i + 1]), full(data[i + 2])));
      if (near < 0.998) values.push([light(i), weight]);
    }
  }
  values.sort((a, b) => a[0] - b[0]);
  const total = values.reduce((s, p) => s + p[1], 0);
  let seen = 0, bright = 1;
  for (const [l, w] of values) { seen += w; if (seen >= total * 0.98) { bright = l; break; } }
  color.multiplyScalar(1 / Math.max(color.r, color.g, color.b, 1e-6));
  return { sun, color, exposure: 0.85 / bright };
}

function makeSunset(renderer, texture) {
  const { data, width, height } = texture.image;
  const { sun, color, exposure } = readSky(data, width, height);
  texture.mapping = THREE.EquirectangularReflectionMapping;

  // Turn the whole sky around until the sun hangs over the ocean, ahead and to the right.
  const wanted = Math.atan2(-Math.cos(SUN_SIDE), Math.sin(SUN_SIDE));
  const turn = Math.atan2(sun.z, sun.x) - wanted;
  const direction = sun.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);

  // For lighting, the sun disc is dimmed: the sun light does that part, and counting
  // it twice would be too bright (and would hide the shadows).
  const most = 6 / exposure, calm = new Uint16Array(data);
  for (let i = 0; i < calm.length; i += 4) {
    const r = full(data[i]), g = full(data[i + 1]), b = full(data[i + 2]), m = Math.max(r, g, b);
    if (m > most) { calm[i] = half(r / m * most); calm[i + 1] = half(g / m * most); calm[i + 2] = half(b / m * most); }
  }
  const forLight = new THREE.DataTexture(calm, width, height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping);
  forLight.flipY = texture.flipY;
  forLight.minFilter = forLight.magFilter = THREE.LinearFilter;
  forLight.colorSpace = THREE.LinearSRGBColorSpace;
  forLight.needsUpdate = true;
  const maker = new THREE.PMREMGenerator(renderer);
  const environment = maker.fromEquirectangular(forLight).texture;
  maker.dispose();
  forLight.dispose();

  // A small copy for the haze. Row 0 is the bottom.
  const w = 256, h = 128, small = new Uint16Array(w * h * 4), bx = width / w, by = height / h;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let j = Math.floor((h - 1 - y) * by); j < (h - y) * by; j++) {
        for (let i = Math.floor(x * bx); i < (x + 1) * bx; i++, n++) for (let c = 0; c < 3; c++) sum[c] += Math.min(full(data[(j * width + i) * 4 + c]), most);
      }
      for (let c = 0; c < 3; c++) small[(y * w + x) * 4 + c] = half(sum[c] / n);
      small[(y * w + x) * 4 + 3] = half(1);
    }
  }
  return {
    name: 'sunset', background: texture, environment, environmentIntensity: 0.9, turn, haze: hazeTexture(small, w, h),
    exposure, soft: 0, direction, lightColor: color, light: 6.5 / exposure,
    lamps: 18 / exposure, beams: 0.3 / exposure, glow: 0.7 / exposure, bloom: { strength: 0.22, radius: 0.5, threshold: 1.0 / exposure },
  };
}

export function createSky(scene, renderer, sun, bloom) {
  const night = makeNight(renderer);
  const soft = new THREE.HemisphereLight(0x7f92e6, 0x3a2c3c, 1);
  scene.add(soft);
  let sunset = null;

  function apply(time) {
    scene.background = time.background;
    scene.environment = time.environment;
    scene.environmentIntensity = time.environmentIntensity;
    scene.backgroundRotation.set(0, time.turn, 0);
    scene.environmentRotation.set(0, time.turn, 0);
    renderer.toneMappingExposure = time.exposure;
    soft.intensity = time.soft;
    sun.setDirection(time.direction);
    sun.light.color.copy(time.lightColor);
    sun.light.intensity = time.light;
    shared.uLampColor.value.copy(LAMP).multiplyScalar(time.lamps);
    shared.uGlow.value = time.glow;
    shared.uHazeMap.value = time.haze;
    shared.uHaze.value.set(time.turn, 1);
    Object.assign(bloom, time.bloom);
    sky.time = time;
  }

  const sky = {
    time: null,
    async use(name) {
      if (name === 'sunset' && !sunset) sunset = makeSunset(renderer, await new HDRLoader().loadAsync(`./sky/${SKY_FILE}`));
      apply(name === 'sunset' ? sunset : night);
    },
  };
  apply(night);
  return sky;
}
