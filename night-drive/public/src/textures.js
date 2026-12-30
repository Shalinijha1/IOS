// Normal maps made in code, nothing is downloaded. Each one starts as a height map
// (how high every point is). The slopes of that height map become the normal map.
//
// In every finished texture: red and green = slope, blue = brightness, alpha = roughness.
import * as THREE from 'three';

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth random hills that fit together at the edges. cells = number of hills per side.
function addNoise(height, size, cells, strength, rnd) {
  const grid = Float32Array.from({ length: cells * cells }, rnd);
  const index = new Int32Array(size), next = new Int32Array(size), mix = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const p = (i / size) * cells, k = Math.floor(p), f = p - k;
    index[i] = k; next[i] = (k + 1) % cells; mix[i] = f * f * (3 - 2 * f);
  }
  for (let y = 0; y < size; y++) {
    const r0 = index[y] * cells, r1 = next[y] * cells, fy = mix[y];
    for (let x = 0; x < size; x++) {
      const a = index[x], b = next[x], fx = mix[x];
      const top = grid[r0 + a] + (grid[r0 + b] - grid[r0 + a]) * fx;
      const low = grid[r1 + a] + (grid[r1 + b] - grid[r1 + a]) * fx;
      height[y * size + x] += (top + (low - top) * fy - 0.5) * strength;
    }
  }
}

// Small round stones pressed into the surface.
function addStones(height, size, count, radius, strength, rnd) {
  for (let i = 0; i < count; i++) {
    const cx = rnd() * size, cy = rnd() * size, r = radius * (0.5 + rnd()), h = strength * (0.4 + 0.6 * rnd());
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d = ((x - cx) ** 2 + (y - cy) ** 2) / (r * r);
        if (d >= 1) continue;
        const at = ((y + size) % size) * size + ((x + size) % size);
        height[at] = Math.max(height[at], h * Math.sqrt(1 - d));
      }
    }
  }
}

// height is in metres; metres = the width of the whole map.
function toTexture(height, size, metres, anisotropy, { tone, rough, slope = 1 }) {
  const data = new Uint8Array(size * size * 4);
  const scale = (size / metres / 2) * slope;
  const pack = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < size; y++) {
    const up = ((y + 1) % size) * size, down = ((y + size - 1) % size) * size, row = y * size;
    for (let x = 0; x < size; x++) {
      const i = row + x;
      const dx = (height[row + ((x + 1) % size)] - height[row + ((x + size - 1) % size)]) * scale;
      const dy = (height[up + x] - height[down + x]) * scale;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      data[i * 4] = pack(0.5 - 0.5 * dx * inv);
      data[i * 4 + 1] = pack(0.5 - 0.5 * dy * inv);
      data[i * 4 + 2] = pack(tone(i));
      data[i * 4 + 3] = pack(rough ? rough(i) : 0.5);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy; // the maximum of this graphics card
  texture.needsUpdate = true;
  return texture;
}

function asphaltGrain(anisotropy) {
  const size = 1024, rnd = random(11), height = new Float32Array(size * size);
  addStones(height, size, 26000, 4.2, 0.0028, rnd);
  addNoise(height, size, 256, 0.0012, rnd);
  addNoise(height, size, 40, 0.0012, rnd);
  return toTexture(height, size, 2.5, anisotropy, { tone: (i) => 0.36 + height[i] * 75 });
}

// Cracks and repaired patches, drawn on a canvas that joins up at the edges.
function asphaltDamage(anisotropy) {
  const size = 2048, metres = 16, px = size / metres, rnd = random(29);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = g.lineCap = 'round';
  const everywhere = (draw) => {
    for (const x of [-size, 0, size]) for (const y of [-size, 0, size]) { g.setTransform(1, 0, 0, 1, x, y); draw(); }
  };

  const patchAreas = [];
  for (let i = 0; i < 7; i++) { // green = patch, blue = the tar line around it
    const w = (0.9 + rnd() * 1.6) * px, h = (1.0 + rnd() * 2.8) * px;
    let x, y, tries = 0;
    do { x = rnd() * size; y = rnd() * size; } while (tries++ < 60 && patchAreas.some((p) => Math.abs(p.x - x) < p.w + w && Math.abs(p.y - y) < p.h + h));
    patchAreas.push({ x, y, w, h });
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * w / 2 + (rnd() - 0.5) * 12, y + b * h / 2 + (rnd() - 0.5) * 12]);
    const shade = 150 + Math.floor(rnd() * 105);
    everywhere(() => {
      g.beginPath();
      corners.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b)));
      g.closePath();
      g.fillStyle = `rgb(0,${shade},0)`;
      g.fill();
      for (const [width, alpha] of [[9, 0.35], [5, 0.6]]) {
        g.lineWidth = width; g.strokeStyle = `rgba(0,0,255,${alpha})`; g.stroke();
      }
    });
  }

  const crack = (x, y, angle, length, width) => { // red = crack
    const points = [[x, y]];
    for (let d = 0; d < length; d += 14) {
      angle += (rnd() - 0.5) * 0.9;
      x += Math.cos(angle) * 14; y += Math.sin(angle) * 14;
      points.push([x, y]);
      if (width > 1.6 && rnd() < 0.07) crack(x, y, angle + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.8), length * (0.2 + rnd() * 0.3), width * 0.6);
    }
    everywhere(() => {
      g.beginPath();
      points.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b)));
      for (const [k, alpha] of [[2.6, 0.22], [1.6, 0.4], [0.8, 0.8]]) {
        g.lineWidth = width * k; g.strokeStyle = `rgba(255,0,0,${alpha})`; g.stroke();
      }
    });
  };
  for (let i = 0; i < 9; i++) crack(rnd() * size, rnd() * size, Math.PI / 2 + (rnd() - 0.5) * 0.7, (3 + rnd() * 5) * px, 1.8 + rnd() * 1.6);
  for (let i = 0; i < 6; i++) crack(rnd() * size, rnd() * size, (rnd() - 0.5) * 0.6, (1 + rnd() * 3) * px, 1.7 + rnd());

  const image = g.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  addNoise(height, size, 12, 0.006, rnd);
  for (let i = 0; i < height.length; i++) {
    height[i] += -0.012 * (image[i * 4] / 255) + 0.007 * Math.min(1, image[i * 4 + 1] / 150) + 0.004 * (image[i * 4 + 2] / 255);
  }
  return toTexture(height, size, metres, anisotropy, {
    tone: (i) => 0.62 * (1 - 0.7 * image[i * 4] / 255) * (1 - 0.42 * image[i * 4 + 1] / 255) * (1 - 0.6 * image[i * 4 + 2] / 255),
    rough: (i) => 0.5 - 0.10 * image[i * 4 + 1] / 255 - 0.32 * image[i * 4 + 2] / 255 + 0.1 * image[i * 4] / 255,
  });
}

// Concrete slabs of 1.6 m: 5 x 5 on an 8 m map.
function paving(anisotropy) {
  const size = 1024, slab = size / 5, rnd = random(47), height = new Float32Array(size * size);
  addNoise(height, size, 400, 0.0014, rnd);
  addNoise(height, size, 90, 0.0018, rnd);
  addNoise(height, size, 14, 0.0025, rnd);
  const shade = Array.from({ length: 25 }, () => 0.44 + rnd() * 0.12);
  const level = Array.from({ length: 25 }, () => (rnd() - 0.5) * 0.004);
  const joint = new Float32Array(size * size), which = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, a = x % slab, b = y % slab;
      const edge = Math.min(a, slab - a, b, slab - b);
      joint[i] = Math.max(0, 1 - Math.max(0, edge - 0.6) / 1.6);
      which[i] = Math.min(4, Math.floor(x / slab)) + 5 * Math.min(4, Math.floor(y / slab));
      height[i] += level[which[i]] - 0.011 * joint[i];
    }
  }
  return toTexture(height, size, 8, anisotropy, { tone: (i) => shade[which[i]] * (1 - 0.6 * joint[i]) + height[i] * 9 });
}

function plaster(anisotropy) {
  const size = 512, rnd = random(83), height = new Float32Array(size * size);
  for (const [cells, strength] of [[7, 0.012], [18, 0.008], [50, 0.005], [140, 0.003]]) addNoise(height, size, cells, strength, rnd);
  return toTexture(height, size, 3, anisotropy, { tone: (i) => 0.5 + height[i] * 9 });
}

// How deep the road lies: 0 = highest, 1 = deepest. Rain water stays where it is deep.
// ground.js compares it with the water level, and that gives the puddles their shapes.
function puddles(anisotropy) {
  const size = 1024, rnd = random(61), height = new Float32Array(size * size);
  for (const [cells, strength] of [[7, 1], [15, 0.62], [34, 0.26], [90, 0.1], [240, 0.035]]) addNoise(height, size, cells, strength, rnd);
  const sorted = Float32Array.from(height).sort(), data = new Uint8Array(size * size * 4);
  const low = sorted[Math.floor(sorted.length * 0.005)], high = sorted[Math.floor(sorted.length * 0.995)];
  for (let i = 0; i < height.length; i++) data[i * 4] = 255 * Math.min(1, Math.max(0, (height[i] - low) / (high - low)));
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createTextures(anisotropy) {
  return {
    grain: asphaltGrain(anisotropy),
    damage: asphaltDamage(anisotropy),
    paving: paving(anisotropy),
    plaster: plaster(anisotropy),
    puddles: puddles(anisotropy),
  };
}
