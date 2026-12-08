// Dust motes around the camera: a few thousand faint specks in a box that follows the camera and wraps
// around, each drifting slowly. Parallax against the far stars gives the sense of depth and motion.
import * as THREE from 'three/webgpu';
import {
  Fn, instancedArray, instanceIndex, hash, vec3, vec4, float, uv, exp, sin, time, uniform, mod, smoothstep,
} from 'three/tsl';

export interface Dust {
  object: THREE.Sprite;
  init: THREE.ComputeNode;
  follow(camera: THREE.Camera): void;
}

export function createDust(count: number, size: number): Dust {
  const base = instancedArray(count, 'vec4'); // xyz = position in the box, w = seed
  const cam = uniform(new THREE.Vector3());

  const init = Fn(() => {
    const i = instanceIndex;
    base.element(i).assign(vec4(hash(i), hash(i.add(7)), hash(i.add(13)), hash(i.add(29))));
  })().compute(count);

  const b = base.element(instanceIndex);
  const L = float(size);
  // Slow drift, own direction per mote, plus a lazy wobble.
  const drift = vec3(b.w.sub(0.5), hash(instanceIndex.add(41)).sub(0.5), hash(instanceIndex.add(53)).sub(0.5)).mul(1.6);
  const wobble = vec3(sin(time.mul(0.3).add(b.w.mul(40))), sin(time.mul(0.23).add(b.w.mul(31))), sin(time.mul(0.27).add(b.w.mul(23)))).mul(0.6);
  const raw = b.xyz.mul(L).add(drift.mul(time)).add(wobble);
  // Wrap into a box centred on the camera.
  const local = mod(raw.sub(cam).add(L.mul(0.5)), L).sub(L.mul(0.5));
  const dist = local.length();
  // Invisible right at the camera and at the box edge, so wrapping never pops.
  const fade = smoothstep(float(1.5), float(5), dist).mul(smoothstep(L.mul(0.5), L.mul(0.25), dist));

  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const d = uv().sub(0.5).length().mul(2);
  const core = exp(d.mul(d).mul(-6));
  const tint = vec3(0.55, 0.7, 1.0).mul(hash(instanceIndex.add(71)).mul(0.5).add(0.5));
  material.positionNode = local.add(cam);
  material.colorNode = vec4(tint.mul(core).mul(fade).mul(0.35), 1);
  material.opacityNode = core.mul(fade);
  material.scaleNode = float(0.12).add(hash(instanceIndex.add(97)).mul(0.12));

  const object = new THREE.Sprite(material);
  object.count = count;
  object.frustumCulled = false;
  return { object, init, follow: (camera) => { cam.value.copy(camera.position); } };
}
