// Background stars: hundreds of thousands of sprites whose positions and colours are computed once
// by a compute shader on the GPU (WebGPU compute; on the WebGL 2 backend three.js emulates it).
import * as THREE from 'three/webgpu';
import {
  Fn, instancedArray, instanceIndex, hash, vec3, vec4, float, select, mix, uv, exp, sin, time, sqrt, cos, TWO_PI, fract,
} from 'three/tsl';

export interface BackgroundStars {
  object: THREE.Sprite;
  init: THREE.ComputeNode;
}

export function createBackgroundStars(count: number, radius: number): BackgroundStars {
  const positions = instancedArray(count, 'vec3');
  const looks = instancedArray(count, 'vec4'); // rgb = colour x brightness, a = twinkle phase

  const init = Fn(() => {
    const i = instanceIndex;
    const u1 = hash(i);
    const u2 = hash(i.add(11));
    const u3 = hash(i.add(23));
    const u4 = hash(i.add(37));
    const u5 = hash(i.add(51));
    const u6 = hash(i.add(67));

    // Two populations: a thin galactic band (most stars) and an even sphere.
    const even = u2.mul(2).sub(1);
    const band = even.mul(even).mul(even).mul(0.22);
    const z = select(u3.lessThan(0.62), band, even);
    const r = sqrt(float(1).sub(z.mul(z)));
    const phi = u1.mul(TWO_PI);
    const dir = vec3(r.mul(cos(phi)), z, r.mul(sin(phi)));
    positions.element(i).assign(dir.mul(float(radius).mul(u4.mul(0.25).add(0.85))));

    // Brightness: a power law, few bright stars and many faint ones. Bright ones exceed 1 and bloom.
    const bright = u5.pow(60).mul(30).add(u5.pow(3).mul(0.55)).add(0.05);
    // Temperature: orange - white - blue.
    const t = u6;
    const warm = vec3(1.0, 0.62, 0.36);
    const white = vec3(1.0, 0.95, 0.9);
    const cool = vec3(0.62, 0.76, 1.0);
    const c = select(t.lessThan(0.5), mix(warm, white, t.mul(2)), mix(white, cool, t.sub(0.5).mul(2)));
    // The band glows a little warmer and denser.
    looks.element(i).assign(vec4(c.mul(bright), hash(i.add(83)).mul(TWO_PI)));
  })().compute(count);

  const material = new THREE.SpriteNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const look = looks.element(instanceIndex);
  const d = uv().sub(0.5).length().mul(2);
  const core = exp(d.mul(d).mul(-9));
  // Every star twinkles at its own pace; two waves beat against each other so it never looks periodic.
  const pace = fract(look.w.mul(7.31)).mul(2.6).add(0.5);
  const twinkle = sin(time.mul(pace).add(look.w)).mul(0.22)
    .add(sin(time.mul(pace.mul(2.71)).add(look.w.mul(3.0))).mul(0.12)).add(0.86);
  material.positionNode = positions.toAttribute();
  material.colorNode = vec4(look.rgb.mul(core).mul(twinkle), 1);
  material.opacityNode = core;
  // Size grows a little with brightness so bright stars read as bigger, not only whiter.
  material.scaleNode = look.rgb.length().sqrt().mul(0.9).add(1.6).mul(float(radius / 1500));

  const object = new THREE.Sprite(material);
  object.count = count;
  object.frustumCulled = false;
  object.renderOrder = -10;
  object.rotation.set(0.55, 0, 0.35); // tilt the galactic band across the view
  return { object, init };
}
