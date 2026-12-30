// The sky, the sun and moon, clouds, rain and the light they give, for every time of the day.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { shared } from './surfaces.js';

const lerp = THREE.MathUtils.lerp, sm = THREE.MathUtils.smoothstep;
export function createSky(scene, renderer, quality) {
  const sky = new Sky(); sky.scale.setScalar(8000); sky.frustumCulled = false; sky.renderOrder = -1; const U = sky.material.uniforms; Object.assign(U, { uNight2: { value: 0 }, uSoft: { value: 0.18 }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uGain: { value: 1 }, uGloom: { value: 0 }, uFlash: { value: 0 } });
  sky.material.fragmentShader = sky.material.fragmentShader.replace('void main() {', /* glsl */ `uniform float uSoft, uNight2, uGain, uGloom, uFlash; uniform vec3 uMoon; float sh(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }\nvoid main() {`)
    .replace('gl_FragColor = vec4( texColor, 1.0 );', /* glsl */ `
      vec3 dirN = normalize(vWorldPosition - cameraPosition); float up = max(dirN.y, 0.0), cover = clamp(dot(texColor, vec3(20.0)), 0.0, 1.0);
      vec3 grey = vec3(dot(texColor, vec3(0.3, 0.5, 0.2))); texColor = mix(texColor, grey * vec3(0.62, 0.67, 0.72) + 0.02 * uGain, uGloom * 0.80);
      texColor = mix(texColor, vec3(dot(texColor, vec3(0.25, 0.55, 0.20))) * vec3(0.96, 1.0, 1.05), uSoft) ;
      if (uNight2 > 0.001) { vec3 night = mix(vec3(0.030, 0.024, 0.034), vec3(0.0032, 0.0055, 0.014), pow(up, 0.42)); night += vec3(0.050, 0.026, 0.012) * exp(-up * 9.0) * smoothstep(0.7, -0.6, dirN.z);
        vec3 g = dirN * 190.0, i = floor(g), f = fract(g) - 0.5; float s = sh(i); float star = step(0.9965, s) * smoothstep(0.30, 0.0, length(f)) * smoothstep(0.02, 0.25, up); night += vec3(0.8, 0.9, 1.0) * star * (0.5 + 1.5 * fract(s * 913.0)) * (1.0 - uGloom);
        float m = dot(dirN, uMoon); night += vec3(0.85, 0.9, 1.0) * (smoothstep(0.99985, 0.99992, m) * 2.4 + pow(max(m, 0.0), 900.0) * 0.12 + pow(max(m, 0.0), 40.0) * 0.012) * (1.0 - 0.8 * uGloom); texColor += night * uNight2; }
      texColor += vec3(0.35, 0.40, 0.55) * uFlash * (0.4 + up);
      { float hi = max(texColor.r, max(texColor.g, texColor.b)); if (uSoft < 0.4 && hi < 200.0) texColor *= mix(1.0, 1.0 / (1.0 + hi * 0.42), smoothstep(0.35, 2.2, hi)) * mix(vec3(1.0), vec3(1.05, 0.93, 0.80), smoothstep(0.8, 6.0, hi)); }
      gl_FragColor = vec4( min(texColor * uGain, vec3(900.0)), 1.0 );`);
  U.cloudScale.value = 0.00018; U.cloudElevation.value = 0.45; scene.add(sky);
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(quality.shadow); Object.assign(sun.shadow.camera, { left: -quality.reach, right: quality.reach, top: quality.reach, bottom: -quality.reach, near: 1, far: 420 }); sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.0002; sun.shadow.radius = 2.2; scene.add(sun, sun.target);
  scene.fog = new THREE.FogExp2(0x9fb4c4, 0.0016);
  const envScene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer), envSky = new THREE.Mesh(sky.geometry, sky.material); envSky.scale.setScalar(8000); envSky.frustumCulled = false; const floorE = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12, 0, Math.PI * 2, Math.PI / 2 - 0.10, Math.PI / 2 + 0.10), new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.BackSide })); envScene.add(envSky, floorE); let env = null, lastEnv = -1e9, was = '';
  const dir = new THREE.Vector3(), moon = new THREE.Vector3(), c = new THREE.Color(), S = { hour: 17.2, rain: 0, wet: 0, cloud: 0.35, night: 0, exposure: 1, flash: 0, sun, sky, dir, day: 1 };
  const snap = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), rot = new THREE.Matrix4();
  let hourWas = -1; S.update = (dt, focus, seconds) => { const jump = Math.abs(S.hour - hourWas); hourWas = S.hour; if (jump > 0.3 && jump < 23.7) dt = 0; // after sleeping, everything changes at once
    const a = (S.hour >= 6 && S.hour < 19.5 ? (S.hour - 6) / 13.5 : 1 + ((S.hour + 4.5) % 24) / 10.5) * Math.PI, h = Math.sin(a); dir.set(Math.cos(a), h * 0.92, 0.42).normalize(); moon.set(-Math.cos(a) * 0.8 , Math.max(-h * 0.8, 0.12), 0.55).normalize();
    const day = sm(dir.y, -0.06, 0.16), dusk = sm(dir.y, -0.16, 0.0), low = 1 - sm(dir.y, 0.02, 0.42), gloom = sm(S.cloud, 0.55, 0.95); S.day = day; S.night = 1 - sm(dir.y, -0.05, 0.11); if (gloom > 0.5) S.night = Math.max(S.night, 0.35 * gloom * low);
    U.sunPosition.value.copy(dir); if (dir.y < 0) U.sunPosition.value.y *= 0.3; U.time.value = seconds; U.rayleigh.value = lerp(1.1, 2.1, low); U.mieCoefficient.value = lerp(0.004, 0.006, low); U.mieDirectionalG.value = 0.82; U.cloudCoverage.value = S.cloud; U.cloudDensity.value = lerp(0.35, 0.85, S.cloud); U.uNight2.value = 1 - dusk; U.uMoon.value.copy(moon); U.uGloom.value = gloom; U.uGain.value = 1; U.uFlash.value = S.flash;
    const sunK = day * (1 - 0.93 * gloom), isDay = dir.y > -0.02; // the one shadow light is the sun by day and the moon by night
    if (isDay) { c.setRGB(1, lerp(0.95, 0.50, low ** 1.5), lerp(0.86, 0.20, low ** 1.5)); sun.intensity = 6.4 * sunK; } else { c.setRGB(0.55, 0.68, 1); sun.intensity = 1.3 * sm(-dir.y, 0.02, 0.2) * (1 - 0.85 * gloom); } sun.color.copy(c);
    const L = isDay ? dir : moon; if (L.y < 0.09) { L.y = 0.09; L.normalize(); }
    // the shadow area follows you in whole steps, so that shadow edges do not swim
    rot.lookAt(L, ax.set(0, 0, 0), ay.set(0, 1, 0)); const step = 2 * quality.reach / quality.shadow; ax.setFromMatrixColumn(rot, 0); ay.setFromMatrixColumn(rot, 1); const u = Math.round(focus.dot(ax) / step) * step, v = Math.round(focus.dot(ay) / step) * step, w = focus.dot(L); snap.copy(ax).multiplyScalar(u).addScaledVector(ay, v).addScaledVector(L, w); sun.target.position.copy(snap); sun.position.copy(snap).addScaledVector(L, 210); sun.target.updateMatrixWorld();
    const f = scene.fog; c.setRGB(lerp(0.016, lerp(0.42, 0.55, low), day), lerp(0.017, lerp(0.56, 0.38, low), day), lerp(0.030, lerp(0.72, 0.32, low), day)); const g = (c.r + c.g + c.b) / 3; f.color.copy(c).lerp(ax.set(g, g, g) && new THREE.Color(g * 0.95, g, g * 1.05), gloom * 0.8).multiplyScalar(1 - 0.35 * gloom * day); f.density = lerp(0.0011, 0.0042, S.rain * 0.7 + gloom * 0.15) + 0.0009 * S.night + 0.0006 * low * day;
    shared.uNight.value = S.night; shared.uWet.value = S.wet; shared.uTime.value = seconds; shared.uRain.value = S.rain; shared.uDayRoom.value = 0.02 + 0.8 * day * (1 - 0.5 * gloom); shared.uInside.value.setRGB(1.9, 1.65, 1.3).multiplyScalar(1 + 2.6 * day); shared.uBounce.value.setRGB(1.0, 0.92, 0.80).multiplyScalar(0.42 * sunK * Math.max(0.2, dir.y) + 0.05 * S.night); shared.uWind.value.set(0.8 + S.rain * 1.6 + 0.3 * gloom, 0, 0.35 + S.rain * 0.5); if (shared.uStorm) shared.uStorm.value = S.rain * 0.6 + gloom * 0.3;
    const want = lerp(lerp(0.95, 0.40, sm(dir.y, 0.0, 0.5)), 1.35, 1 - day) * (1 + 0.55 * gloom * day); S.exposure += (want - S.exposure) * Math.min(1, dt * 1.5 + (dt === 0 ? 1 : 0));
    // light from the sky, made again when it has changed enough
    const key = `${Math.round(dir.y * 45)}|${Math.round(dir.x * 14)}|${Math.round(S.cloud * 10)}`; if (key !== was && (seconds - lastEnv > 1.5 || dt === 0)) { was = key; lastEnv = seconds; floorE.material.color.setRGB(0.15, 0.145, 0.14).multiplyScalar(0.03 + 3.0 * sunK * Math.max(0.12, dir.y) + 0.4 * day); U.showSunDisc.value = 0; U.uSoft.value = 0.5; const old = env; env = pmrem.fromScene(envScene, 0, 1, 10000); U.showSunDisc.value = 1; U.uSoft.value = 0.18; scene.environment = env.texture; old?.dispose(); }
    scene.environmentIntensity = lerp(lerp(0.85, 1.0, low), 9.0, 1 - sm(dir.y, -0.12, -0.01));
  };
  S.setQuality = (q) => { quality = q; }; S.envMap = () => env?.texture; return S;
}
