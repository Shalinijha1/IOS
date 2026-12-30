// Light you can see in the air: the searchlight, and the light in the fog under the street
// lamps. Every beam is a cone with its own shader. For each pixel the shader walks through
// the cone and adds up the lit fog on the way. The fog light is strongest at the lamp, fades
// with the distance and reaches exactly zero at the side of the cone, so there is no edge.
// It stops at whatever stands in the way (it reads the depth of the picture).
import * as THREE from 'three';
import { BLOCK, LAMP_LIGHT_X, LAMP_LIGHT_Y, LAMP_SPACING } from './config.js';
import { isBridge } from './bridge.js';

const LAMP_ROWS = 14;

export function createBeams() {
  const most = 1 + LAMP_ROWS * 2;
  const cone = new THREE.CylinderGeometry(1, 1, 1, 28, 1).translate(0, 0.5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(cone.index);
  geometry.setAttribute('position', cone.attributes.position);
  const list = (name, size) => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  };
  const from = list('iFrom', 3), way = list('iWay', 3), shape = list('iShape', 4), light = list('iLight', 3);
  const uniforms = {
    tDepth: { value: null }, uToWorld: { value: new THREE.Matrix4() }, uPixel: { value: new THREE.Vector2(1, 1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true,
    // Add light to the color, but leave the marker in the alpha channel alone.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute vec3 iFrom, iWay, iLight;
      attribute vec4 iShape; // radius at the lamp, growth per metre, length, how fast it fades
      varying vec3 vAt; flat varying vec3 vFrom, vWay, vLight; flat varying vec4 vShape;
      void main() {
        vec3 side = normalize(cross(iWay, abs(iWay.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
        vec3 other = cross(side, iWay);
        float h = position.y * iShape.z, r = (iShape.x + h * iShape.y) * 1.03; // 28 flat sides around a round cone
        vAt = iFrom + iWay * h + (side * position.x + other * position.z) * r;
        vFrom = iFrom; vWay = iWay; vLight = iLight; vShape = iShape;
        gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDepth; uniform mat4 uToWorld; uniform vec2 uPixel;
      varying vec3 vAt; flat varying vec3 vFrom, vWay, vLight; flat varying vec4 vShape;
      void main() {
        vec3 ray = vAt - cameraPosition;
        float end = length(ray);
        ray /= end;
        vec2 uv = gl_FragCoord.xy * uPixel;
        vec4 seen = uToWorld * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0);
        end = min(end, distance(seen.xyz / seen.w, cameraPosition));

        // Where does the view line enter the cone?
        vec3 o = cameraPosition - vFrom;
        float oh = dot(o, vWay), rh = dot(ray, vWay), k = vShape.y, r0 = vShape.x + oh * k;
        vec3 oq = o - vWay * oh, rq = ray - vWay * rh;
        float a = dot(rq, rq) - k * k * rh * rh, b = dot(oq, rq) - r0 * k * rh, c = dot(oq, oq) - r0 * r0;
        float start = 0.0;
        if (!(c < 0.0 && oh > 0.0 && oh < vShape.z)) {
          start = 1e9;
          float d = b * b - a * c;
          if (d > 0.0 && abs(a) > 1e-6) {
            d = sqrt(d);
            for (int i = 0; i < 2; i++) {
              float t = (-b + (i == 0 ? -d : d)) / a, h = oh + rh * t;
              if (t > 0.0 && h > 0.0 && h < vShape.z) start = min(start, t);
            }
          }
          for (int i = 0; i < 2; i++) { // the round ends
            float h = i == 0 ? 0.0 : vShape.z, t = (h - oh) / rh;
            vec3 q = oq + rq * t;
            float r = vShape.x + h * k;
            if (t > 0.0 && dot(q, q) < r * r) start = min(start, t);
          }
        }
        if (start >= end) discard;
        const int STEPS = 12;
        float part = (end - start) / float(STEPS), sum = 0.0;
        for (int i = 0; i < STEPS; i++) {
          float t = start + (float(i) + 0.5) * part, h = oh + rh * t;
          vec3 q = oq + rq * t;
          float r = vShape.x + h * k, edge = max(0.0, 1.0 - dot(q, q) / (r * r)), along = clamp(h / vShape.z, 0.0, 1.0);
          sum += edge * edge * exp(-along * vShape.w) * (1.0 - smoothstep(0.7, 1.0, along)) * smoothstep(0.0, 0.012, along) * vShape.x / r;
        }
        gl_FragColor = vec4(vLight * sum * part, 0.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const size = new THREE.Vector2();

  return {
    scene, mesh, material, geometry,
    // distance: road metre. search: { from, to, strength }. lampColor: light of one street lamp.
    update(distance, search, lampColor) {
      const path = search.to.clone().sub(search.from), length = path.length();
      path.divideScalar(length);
      from.setXYZ(0, ...search.from);
      way.setXYZ(0, ...path);
      shape.setXYZW(0, 0.22, 0.115, length + 9, 1.9); // it ends below the road, never above it
      light.setXYZ(0, 0.8 * search.strength, 0.88 * search.strength, search.strength);
      let n = 1;
      const first = Math.floor(distance / LAMP_SPACING) - 1;
      for (let i = first; i < first + LAMP_ROWS; i++) {
        const metre = (i + 0.5) * LAMP_SPACING;
        if (isBridge(Math.floor(metre / BLOCK)) && ((i % 3) + 3) % 3 === 1) continue; // no lamp in the canal
        const far = Math.max(0, 1 - Math.max(0, metre - distance) / (LAMP_ROWS * LAMP_SPACING - 14));
        for (const side of [-1, 1]) {
          from.setXYZ(n, side * LAMP_LIGHT_X, LAMP_LIGHT_Y, distance - metre);
          way.setXYZ(n, 0, -1, 0);
          shape.setXYZW(n, 0.3, 0.72, LAMP_LIGHT_Y + 2.4, 1.5);
          const s = 0.0021 * Math.min(1, far * 2);
          light.setXYZ(n++, lampColor.r * s, lampColor.g * s, lampColor.b * s);
        }
      }
      geometry.instanceCount = n;
      for (const attribute of [from, way, shape, light]) attribute.needsUpdate = true;
    },
    // Adds the beams to a picture that is already there. depth: how far away everything in it is.
    draw(renderer, camera, target, depth) {
      uniforms.tDepth.value = depth;
      uniforms.uToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      size.set(target.width, target.height);
      uniforms.uPixel.value.set(1 / size.x, 1 / size.y);
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.autoClear = auto;
    },
  };
}
