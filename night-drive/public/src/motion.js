// Motion blur, the very last effect. For every pixel it works out where that spot of the
// street was in the picture before (from its depth, the two cameras and the metres driven),
// and smears the picture along that way. Your car, the police and the neon signs carry a
// "stay sharp" mark in the alpha channel: they are not smeared, and not mixed into the rest.
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const SHUTTER = 1 / 80; // seconds of movement in one picture. The same on slow and fast computers.

export class MotionBlurPass extends Pass {
  constructor() {
    super();
    this.source = null; // the picture whose depth is used
    this.seconds = 0; // time since the picture before. 0 = no blur
    this.metres = 0; // driven in that time
    this.before = new THREE.Matrix4();
    this.now = new THREE.Matrix4();
    this.uniforms = {
      tPicture: { value: null }, tDepth: { value: null }, uToWorld: { value: new THREE.Matrix4() }, uBefore: { value: new THREE.Matrix4() },
      uMetres: { value: 0 }, uAmount: { value: 0 }, uShape: { value: 1 },
    };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tPicture, tDepth; uniform mat4 uToWorld, uBefore; uniform float uMetres, uAmount, uShape; varying vec2 vUv;
        vec3 toLight(vec3 c) { return c * c; } // blur light, not screen colors: bright points stay bright
        void main() {
          vec4 here = texture2D(tPicture, vUv);
          gl_FragColor = vec4(here.rgb, 1.0);
          if (uAmount <= 0.0 || here.a > 0.98) return;
          vec4 spot = uToWorld * vec4(vec3(vUv, texture2D(tDepth, vUv).r) * 2.0 - 1.0, 1.0);
          spot /= spot.w;
          spot.z -= uMetres; // the street slides towards you
          vec4 was = uBefore * spot;
          if (was.w <= 0.0) return;
          vec2 way = (vUv - (was.xy / was.w * 0.5 + 0.5)) * uAmount;
          float far = length(way * vec2(uShape, 1.0));
          way *= min(1.0, 0.07 / max(far, 1e-6));
          if (far < 0.0004) return;
          const int STEPS = 14;
          float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
          vec3 sum = toLight(here.rgb) * 0.02;
          float count = 0.02;
          for (int i = 0; i < STEPS; i++) {
            vec4 c = texture2D(tPicture, vUv + way * ((float(i) + 0.5 + shift) / float(STEPS) - 0.5));
            float use = 1.0 - c.a;
            sum += toLight(c.rgb) * use;
            count += use;
          }
          gl_FragColor.rgb = mix(sqrt(sum / count), here.rgb, here.a);
        }`,
    }));
  }

  // Call this for every picture, before it is drawn.
  remember(camera, metres, seconds) {
    this.before.copy(this.now);
    this.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.uniforms.uToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.uniforms.uBefore.value.copy(this.before);
    this.uniforms.uMetres.value = metres;
    this.uniforms.uAmount.value = seconds > 0 ? SHUTTER / Math.max(seconds, 1 / 240) : 0;
    this.uniforms.uShape.value = camera.aspect;
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tPicture.value = readBuffer.texture;
    this.uniforms.tDepth.value = this.source();
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}
