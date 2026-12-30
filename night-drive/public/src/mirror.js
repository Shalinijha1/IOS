// The reflection in the wet road. The whole scene is drawn a second time with a camera
// mirrored at the road plane (y = 0), so everything in the reflection stands exactly where
// it should. ground.js then blurs it: sharp in the puddles, soft on the rough asphalt.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { shared } from './materials.js';

const SCALE = 0.5; // half the width and height of the picture

export function createMirror(scene, beams) {
  const raw = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  // The finished reflection, with smaller and smaller copies (mipmaps) for the blur.
  const soft = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const camera = new THREE.PerspectiveCamera();
  const calm = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tPicture: { value: raw.texture }, uMost: { value: 10 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // A cap on the brightest points, or one tiny sun would spread over the whole road.
    fragmentShader: `uniform sampler2D tPicture; uniform float uMost; varying vec2 vUv;
      void main() { vec3 c = max(texture2D(tPicture, vUv).rgb, 0.0); float m = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * min(1.0, uMost / max(m, 1e-4)), 1.0); }`,
    depthTest: false, depthWrite: false,
  }));
  const plane = new THREE.Plane(), q = new THREE.Vector4(), clip = new THREE.Vector4();
  const at = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3();
  const half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  return {
    raw, soft, camera,
    setSize(width, height) {
      const w = Math.max(2, Math.round(width * SCALE)), h = Math.max(2, Math.round(height * SCALE));
      raw.setSize(w, h);
      soft.setSize(w, h);
      shared.uMirrorSize.value.set(w, h);
    },
    // hidden: things that lie in or below the road and cannot be mirrored in it.
    draw(renderer, eye, hidden, exposure) {
      eye.updateMatrixWorld();
      at.setFromMatrixPosition(eye.matrixWorld);
      look.set(0, 0, -1).transformDirection(eye.matrixWorld).add(at);
      up.set(0, 1, 0).transformDirection(eye.matrixWorld);
      camera.position.set(at.x, -at.y, at.z);
      camera.up.set(up.x, -up.y, up.z).negate();
      camera.lookAt(look.x, -look.y, look.z);
      camera.near = eye.near; camera.far = eye.far;
      camera.updateMatrixWorld();
      camera.projectionMatrix.copy(eye.projectionMatrix);

      const matrix = shared.uMirrorMatrix.value.copy(half).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      // Cut away everything below the road: its plane becomes the near plane of this camera.
      plane.set(up.set(0, 1, 0), 0).applyMatrix4(camera.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = camera.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

      const shown = hidden.map((o) => o.visible);
      hidden.forEach((o) => { o.visible = false; });
      shared.uCamWorld.value.copy(camera.matrixWorld);
      renderer.setRenderTarget(raw);
      renderer.clear();
      renderer.render(scene, camera);
      hidden.forEach((o, i) => { o.visible = shown[i]; });
      calm.material.uniforms.uMost.value = 14 / exposure;
      renderer.setRenderTarget(soft);
      calm.render(renderer);
      beams.draw(renderer, camera, soft, raw.depthTexture);
      renderer.setRenderTarget(null);
      shared.tMirror.value = soft.texture;
      return matrix;
    },
  };
}
