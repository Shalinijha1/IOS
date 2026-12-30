// The streets, the beach, the woods and the ocean.
import * as THREE from 'three';
import * as L from './layout.js';
import { lit, pbr, shared } from './surfaces.js';
import { BED_GLSL, bedMap, islandGround } from './island.js';

// Height of the waves. The same formula runs in the shader below, so boats float on what you see.
const WAVES = [[0.9, 0.44, 0.17, 0.085, 1.0], [-0.35, 0.94, 0.10, 0.16, 1.45], [0.5, -0.86, 0.055, 0.33, 2.1]];
export function waveHeight(x, z, t, storm = 0) {
  const calm = THREE.MathUtils.clamp((x > L.QUAY && z < 125 ? 0.35 : (z - 165) / 60), 0.12, 1) * (1 + storm * 0.9);
  let y = 0; for (const [dx, dz, a, k, w] of WAVES) y += a * Math.sin((dx * x + dz * z) * k + t * w);
  return L.SEA + y * calm;
}

export function buildGround(scene, physics) {
  const group = new THREE.Group(); scene.add(group);
  const plain = (g) => { g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); return g; };
  // ---------- streets ----------
  const X0 = L.AVENUES[0] - L.ROAD, X1 = L.AVENUES[4] + L.ROAD, Z0 = L.STREETS[0] - L.ROAD, Z1 = L.STREETS[3] + L.ROAD;
  const flat = (x0, z0, x1, z1, y) => { const g = plain(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2)), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), -p.getZ(i)); return g; };
  const road = pbr('asphalt_02', 4.2, { roughness: 1 }, { key: 'road', wet: false,
    head: /* glsl */ `uniform sampler2D tMirror; uniform mat4 uMirrorMatrix; uniform vec2 uMirrorSize; uniform float uMirror; float puddle = 0.0, paint = 0.0;
      float bar(float d, float w) { float a = fwidth(d) + 1e-4; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
      float past(float v, float e) { float a = fwidth(v) + 1e-4; return smoothstep(e - a, e + a, v); }`,
    color: /* glsl */ `
      vec2 P = vWorld.xz, S = vec2(mod(P.x + 300.0, 120.0) - 60.0, mod(P.y + 210.0, 90.0) - 45.0); if (P.x > 300.0 && P.x < 540.0) S.x = 59.0; float level = step(vWorld.y, 0.05); // from the middle of the nearest avenue and street; the bridge has no crossings
      bool av = abs(S.x) < abs(S.y) + 0.0 ? abs(S.x) < 7.5 : false; if (abs(S.x) < 7.0 && abs(S.y) >= 7.0) av = true; else if (abs(S.y) < 7.0 && abs(S.x) >= 7.0) av = false;
      bool mid = abs(S.x) < 7.0 && abs(S.y) < 7.0; float across = av ? S.x : S.y, s = av ? abs(S.y) : abs(S.x), lane = av ? S.x * S.y : -S.x * S.y, go = av ? P.y : P.x;
      if (!mid) {
        paint += (bar(across - 0.13, 0.055) + bar(across + 0.13, 0.055)) * past(s, 12.6) * 2.0;
        paint += bar(abs(across) - 4.55, 0.05) * past(s, 16.0) * past(abs(fract(go / 6.6) - 0.5), 0.32);
        paint += bar(abs(across) - 4.55, 0.05) * past(s, 12.6) * (1.0 - past(s, 17.0));
        paint += bar(s - 12.2, 0.22) * step(0.0, lane) * step(abs(across), 4.6) * step(0.22, abs(across));
        paint += bar(s - 9.5, 1.5) * past(abs(fract(across / 1.15) - 0.5), 0.24) * step(abs(across), 6.6);
        float yellow = step(1.5, paint); paint = min(paint, 1.0);
        float worn = 0.45 + 0.55 * smoothstep(0.30, 0.52, fbm(P * 2.6)); paint *= worn;
        diffuseColor.rgb *= 0.86 - 0.16 * bar(abs(abs(across) - 2.25) - 0.78, 0.26) * 1.0 + 0.10 * n2(vec2(across * 0.7, go * 0.05));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.62), vec3(0.62, 0.40, 0.05), yellow), paint * 0.92);
      }
      diffuseColor.rgb *= 0.55 + 0.42 * fbm(P * 0.11) + 0.25 * fbm(P * 0.9);
      float crack = abs(fbm(P * 0.55) - 0.46); diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.004, 0.0, crack) * smoothstep(0.45, 0.6, n2(P * 0.09));
      vec2 mh = vec2(mod(P.x + 300.0, 120.0) - 61.4, mod(P.y + 210.0, 45.0) - 22.0); if (!av) mh = vec2(mod(P.y + 210.0, 90.0) - 46.4, mod(P.x + 300.0, 60.0) - 31.0); float r = length(mh); if (r < 0.42) { diffuseColor.rgb = vec3(0.06) * (0.7 + 0.5 * step(0.5, fract(atan(mh.y, mh.x) * 2.55 + floor(r * 9.0) * 0.5)) + 0.4 * step(0.38, r)); paint = 1.0; }
      float gutter = smoothstep(5.6, 6.9, abs(across)) * (mid ? 0.0 : 1.0); float low = fbm(P * 0.17 + 11.0) + 0.10 * n2(P * 1.3) + 0.12 * gutter; puddle = smoothstep(0.545, 0.60, low) * smoothstep(0.35, 0.9, uWet) * level;
      diffuseColor.rgb *= mix(1.0, 0.48, uWet) * mix(1.0, 0.75, puddle);`,
    rough: 'roughnessFactor = clamp(roughnessFactor * 0.95 + 0.05 - paint * 0.15, 0.3, 1.0); roughnessFactor = mix(roughnessFactor, 0.32 + 0.25 * roughnessFactor, uWet); roughnessFactor = mix(roughnessFactor, 0.04, puddle);',
    normal: /* glsl */ `{ vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); vec2 ring = vec2(0.0);
      if (uRain > 0.01 && puddle > 0.01) for (int k = 0; k < 3; k++) { vec2 g = vWorld.xz * 3.1 + float(k) * 5.3, i = floor(g), f = fract(g) - 0.5; float t = fract(uTime * 1.3 + h21(i + float(k))); vec2 c = (vec2(h21(i * 1.7), h21(i * 2.3)) - 0.5) * 0.5; float d = length(f - c); ring += normalize(f - c + 1e-4) * sin((d - t * 0.5) * 48.0) * smoothstep(0.09, 0.0, abs(d - t * 0.5)) * (1.0 - t); }
      normal = normalize(mix(normal, normalize(up + (viewMatrix * vec4(ring.x, 0.0, ring.y, 0.0)).xyz * 0.16 * uRain), puddle)); }`,
    end: /* glsl */ `if (uMirror > 0.001 && uWet > 0.01 && vWorld.y < 0.05) { // the mirrored picture, soft on rough asphalt and sharp in puddles
      vec4 m = uMirrorMatrix * vec4(vWorld, 1.0); vec3 nw = inverseTransformDirection(normal, viewMatrix); vec2 uvm = m.xy / m.w + nw.xz * mix(0.035, 0.05, puddle); float lod = mix(4.6, 0.0, puddle); vec3 c = vec3(0.0);
      if (puddle > 0.9) c = textureLod(tMirror, uvm, 0.0).rgb; else { vec2 px = exp2(lod) / uMirrorSize; c = (textureLod(tMirror, uvm, lod).rgb * 2.0 + textureLod(tMirror, uvm + vec2(0.0, px.y * 1.6), lod).rgb + textureLod(tMirror, uvm - vec2(0.0, px.y * 1.6), lod).rgb) * 0.25; }
      float cosv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0); float k = uMirror * uWet * mix(0.55, 1.0, puddle);
      reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, c * (F * mix(1.5, 1.25, puddle) + mix(0.012, 0.03, puddle)), k); }` });
  const streets = new THREE.Mesh(flat(X0, Z0, X1, Z1, 0), road); streets.receiveShadow = true; streets.renderOrder = 0.5; group.add(streets);
  physics.fixedBox((X0 + X1) / 2, -1, (Z0 + Z1) / 2 + 5, (X1 - X0) / 2 + 9, 1, (Z1 - Z0) / 2 + 15);
  // ---------- land around the city ----------
  const grass = pbr('leafy_grass', 3.6, {}, { key: 'grass2', color: 'diffuseColor.rgb *= vec3(0.62, 0.92, 0.45) * (0.5 + 0.9 * fbm(vWorld.xz * 0.05));' }), dust = pbr('concrete_pavement', 5);
  const woods = new THREE.Mesh(flat(-900, -900, L.AVENUES[0] - L.ROAD - 5, L.BEACH, 0.12), grass), back = new THREE.Mesh(flat(L.AVENUES[0] - L.ROAD - 5, -900, L.QUAY, Z0 - 5, 0.10), dust); for (const m of [woods, back]) { m.receiveShadow = true; group.add(m); }
  physics.fixedBox(-420, -0.88, -100, 420 - 252 , 1, 224); physics.fixedBox(-22, -0.9, Z0 - 505, 278, 1, 500);
  const quay = new THREE.Mesh(new THREE.BoxGeometry(3, 9, 723).translate(L.QUAY - 1.45, -4.38, -538.5), dust); { const g = quay.geometry; plain(g); const P = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getZ(i), P.getY(i) + P.getX(i)); } group.add(quay);
  // ---------- the beach ----------
  const bx0 = -420, bx1 = 262, bz0 = L.BEACH, bz1 = 300, nx = 170, nz = 70, g = new THREE.PlaneGeometry(1, 1, nx, nz), p = g.attributes.position, u = g.attributes.uv;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = j * (nx + 1) + i, x = bx0 + (bx1 - bx0) * i / nx, z = bz0 + (bz1 - bz0) * (j / nz) ** 1.4; const y = Math.abs(x) < 6 && z < L.PIER.end + 2 ? L.groundHeight(x < 0 ? -7 : 7, z) : L.groundHeight(x, z); p.setXYZ(k, x, y, z); u.setXY(k, x, -z); }
  g.computeVertexNormals(); plain(g);
  const sand = pbr('coast_sand_01', 3.4, {}, { key: 'sand', wet: false, color: `{ float damp = smoothstep(${(L.SEA + 0.75).toFixed(2)}, ${(L.SEA + 0.25).toFixed(2)}, vWorld.y + 0.10 * n2(vWorld.xz * 0.3)); damp = max(damp, uWet * 0.7); diffuseColor.rgb *= vec3(1.02, 0.95, 0.84) * mix(1.12, 0.55, damp); wetHere = damp; }`, rough: 'roughnessFactor = mix(roughnessFactor, 0.28, wetHere);' });
  const beach = new THREE.Mesh(g, sand); beach.receiveShadow = true; group.add(beach);
  physics.fixedMesh(Float32Array.from(p.array), Uint32Array.from(g.index.array));
  // ---------- the ocean ----------
  const fine = new THREE.PlaneGeometry(900, 700, 220, 170).rotateX(-Math.PI / 2), ocean = lit(new THREE.MeshStandardMaterial({ color: 0x04202a, roughness: 0.07, metalness: 0, transparent: true, envMapIntensity: 1.0 }), { key: 'sea', wet: false, inside: false,
    vhead: 'uniform float uStorm; float wav(vec2 q) { return 0.17 * sin(dot(q, vec2(0.9, 0.44)) * 0.085 + uTime) + 0.10 * sin(dot(q, vec2(-0.35, 0.94)) * 0.16 + uTime * 1.45) + 0.055 * sin(dot(q, vec2(0.5, -0.86)) * 0.33 + uTime * 2.1); }', vertex: /* glsl */ `{ vec2 q = (modelMatrix * vec4(position, 1.0)).xz; float calm = clamp(q.x > ${L.QUAY.toFixed(1)} && q.y < 125.0 ? 0.35 : (q.y - 165.0) / 60.0, 0.12, 1.0) * (1.0 + uStorm * 0.9); transformed.y += wav(q) * calm; }`,
    head: 'uniform sampler2D tBed; float seaDepth; float swell(vec2 p) { return fbm(p) + 0.5 * n2(p * 2.7 + uTime * 0.6); }',
    color: /* glsl */ `{ float s = vWorld.z - ${L.BEACH.toFixed(1)}; float bed = s < 46.0 ? mix(0.05, -1.0, pow(max(s, 0.0) / 46.0, 1.3)) : mix(-1.0, -8.0, min((s - 46.0) / 80.0, 1.0)); if (vWorld.x > 205.0) bed = mix(bed, -8.0, min((vWorld.x - 205.0) / 45.0, 1.0)); if (vWorld.x > ${L.QUAY.toFixed(1)}) bed = -7.0; ${BED_GLSL}
      seaDepth = vWorld.y - bed; float k = 1.0 - exp(-max(seaDepth, 0.0) * 0.42); diffuseColor.rgb = mix(vec3(0.05, 0.30, 0.30), vec3(0.004, 0.040, 0.065), k); diffuseColor.a = clamp(0.12 + 1.25 * (1.0 - exp(-max(seaDepth, 0.0) * 1.1)), 0.0, 0.97);
      float line = sin(seaDepth * 7.0 - uTime * 0.9 + 3.0 * n2(vWorld.xz * 0.12)); float foam = smoothstep(0.55, 0.95, line * 0.5 + 0.5 + 0.3 * (fbm(vWorld.xz * 0.9 + uTime * 0.05) - 0.4)) * smoothstep(1.3, 0.1, seaDepth) * smoothstep(0.38, 0.62, fbm(vWorld.xz * 1.7 + uTime * 0.1) + 0.15); foam = max(foam, smoothstep(0.14, 0.0, seaDepth) * 0.8); foam *= max(step(vWorld.x, ${L.QUAY.toFixed(1)}), step(545.0, vWorld.x));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75), foam); diffuseColor.a = max(diffuseColor.a, foam * 0.9); wetHere = foam; }`,
    rough: 'roughnessFactor = mix(0.07 + 0.10 * smoothstep(40.0, 400.0, length(vViewPosition)), 0.7, wetHere);',
    normal: /* glsl */ `{ vec2 q = vWorld.xz; float d = length(vViewPosition), e = 0.05 + d * 0.004, k = 0.60 / (1.0 + d * 0.006); vec2 w1 = vec2(uTime * 0.22, uTime * 0.13), w2 = vec2(-uTime * 0.17, uTime * 0.26);
      #define SW(p) (swell((p) * 0.55 + w1) * 0.55 + swell((p) * 0.21 + w2) * 1.1 + (d < 60.0 ? n2((p) * 2.6 + w2 * 5.0) * 0.10 : 0.0))
      float h0 = SW(q), hx = SW(q + vec2(e, 0.0)), hz = SW(q + vec2(0.0, e)); vec3 nw = normalize(vec3((h0 - hx) / e * k * 0.42, 1.0, (h0 - hz) / e * k * 0.42)); normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }`,
    uniforms: { tBed: bedMap(), uStorm: (shared.uStorm ??= { value: 0 }) } });
  ocean.userData.sea = true; const sea = new THREE.Mesh(fine, ocean); sea.position.set(60, L.SEA, 470); sea.renderOrder = 1; sea.receiveShadow = true; sea.frustumCulled = false;
  const harbour = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1100, 66, 80).rotateX(-Math.PI / 2), ocean); harbour.position.set(L.QUAY + 500, L.SEA, -430); harbour.renderOrder = 1;
  const wide = new THREE.Mesh(new THREE.PlaneGeometry(9000, 5000).rotateX(-Math.PI / 2), ocean); wide.position.set(0, L.SEA - 0.5, 820 + 2500 - 0.01); wide.renderOrder = 0.9; const west = new THREE.Mesh(new THREE.PlaneGeometry(4000, 700).rotateX(-Math.PI / 2), ocean); west.position.set(-390 - 2000, L.SEA - 0.05, 470); const east = new THREE.Mesh(new THREE.PlaneGeometry(4000, 1800).rotateX(-Math.PI / 2), ocean); east.position.set(L.QUAY + 1000 + 2000 - 0.01, L.SEA - 0.05, -80);
  const gap = new THREE.Mesh(new THREE.PlaneGeometry(746, 700).rotateX(-Math.PI / 2), ocean); gap.position.set(883, L.SEA, 470); group.add(sea, harbour, wide, west, east, gap);
  const isle = islandGround(group, physics, road, flat);
  return { group, streets, sea: [sea, harbour, wide, west, east, gap], hiddenInMirror: [streets, ...isle, sea, harbour, wide, west, east, gap, beach] };
}

// Towers far away, only for the view.
export function buildSkyline(scene) {
  const rnd = L.random(5), list = []; for (let k = 0; k < 330; k++) { const x = -520 + rnd() * 1250, z = -235 - rnd() ** 1.3 * 620, near = Math.exp(-(((x - 60) / 330) ** 2)); const o = [x, z, 18 + rnd() * 22, (18 + rnd() * 40) + near * rnd() * 170, 18 + rnd() * 20]; if (x < 236) list.push(o); }
  for (let k = 0; k < 90; k++) list.push([420 + rnd() * 900, -1160 - rnd() * 260, 16 + rnd() * 20, 14 + rnd() * 75, 16 + rnd() * 18]);
  const m = lit(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 }), { key: 'far', inside: false, vhead: 'varying vec3 vBox; varying vec3 vN; varying float vId;', vertex: 'vBox = (instanceMatrix * vec4(position, 1.0)).xyz; vN = normal; vId = instanceMatrix[3].x;', head: 'varying vec3 vBox; varying vec3 vN; varying float vId; float farWin = 0.0;',
    color: 'if (abs(vN.y) < 0.5) { vec2 q = vec2(abs(vN.x) > 0.5 ? vBox.z : vBox.x, vBox.y); vec2 c = q / vec2(3.2, 3.6), f = fract(c); float blur = clamp(length(fwidth(c)), 0.0, 1.0); farWin = mix(step(0.14, f.x) * step(f.x, 0.86) * step(0.25, f.y) * step(f.y, 0.88), 0.45, blur); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.07, 0.08), farWin * 0.8); }', glow: '{ vec2 q = vec2(abs(vN.x) > 0.5 ? vBox.z : vBox.x, vBox.y); float on = step(0.60, h21(floor(q / vec2(3.2, 3.6)) + vId)); totalEmissiveRadiance += farWin * on * uNight * mix(vec3(1.0, 0.70, 0.38), vec3(0.7, 0.85, 1.0), h21(floor(q / vec2(3.2, 3.6)) + 9.0 + vId)) * 0.75; }' });
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), m, list.length), M = new THREE.Matrix4(), c = new THREE.Color(); list.forEach(([x, z, w, h, d], i) => { inst.setMatrixAt(i, M.makeScale(w, h, d).setPosition(x, x > 600 ? -1 : 0, z)); inst.setColorAt(i, c.setHSL(0.08 + rnd() * 0.5, 0.06 + rnd() * 0.10, 0.27 + rnd() * 0.24)); }); inst.frustumCulled = false; scene.add(inst);
  // the far shore on which the last ones stand
  const land = new THREE.Mesh(new THREE.BoxGeometry(1500, 3, 700), new THREE.MeshStandardMaterial({ color: 0x5b6b48, roughness: 1 })); land.position.set(900, L.SEA - 0.4, -1460); scene.add(land); return inst;
}
