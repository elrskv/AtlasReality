// Procedural model: a star with a boiling surface (granulation, spots, limb darkening) and a corona.
// Everything is computed in TSL shaders; colours are HDR (above 1) so bloom and tone mapping shape them.
import * as THREE from 'three/webgpu';
import {
  Fn, vec3, vec4, float, uv, time, positionLocal, normalView, positionViewDirection, mix, smoothstep, exp, pow,
  mx_fractal_noise_float, mx_worley_noise_float, atan, uniform, clamp,
} from 'three/tsl';

export interface Sun {
  group: THREE.Group;
  light: THREE.PointLight;
  radius: number;
}

export function createSun(radius: number, segments: number): Sun {
  const group = new THREE.Group();

  // Surface.
  const surface = new THREE.MeshBasicNodeMaterial();
  surface.colorNode = Fn(() => {
    const p = positionLocal.div(radius);
    const flow = vec3(time.mul(0.045), time.mul(-0.033), time.mul(0.024));
    // Granulation cells: Worley noise, boiling slowly.
    const cells = mx_worley_noise_float(p.mul(58.0).add(flow.mul(9.0)));
    const turbulence = mx_fractal_noise_float(p.mul(2.2).add(flow), 4, 2.0, 0.55, 1.0);
    const spots = smoothstep(0.5, 0.7, mx_fractal_noise_float(p.mul(3.2).sub(flow.mul(0.5)), 3, 2.0, 0.5, 1.0));
    const heat = clamp(cells.mul(-0.3).add(0.85).add(turbulence.mul(0.85)), 0.0, 1.4);

    const deep = vec3(0.9, 0.16, 0.02);
    const hot = vec3(1.0, 0.48, 0.1);
    const white = vec3(1.0, 0.72, 0.36);
    const col = mix(mix(deep, hot, smoothstep(0.2, 0.9, heat)), white, smoothstep(0.95, 1.35, heat));
    // Limb darkening: the edge of the disc is cooler and dimmer.
    const mu = clamp(normalView.dot(positionViewDirection), 0.0, 1.0);
    const limb = pow(mu, 0.45);
    const edge = mix(vec3(1.0, 0.35, 0.1), vec3(1.0), mu);
    const dark = float(1).sub(spots.mul(0.6));
    return vec4(col.mul(edge).mul(limb).mul(dark).mul(2.4), 1);
  })();
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, segments, segments / 2), surface);
  group.add(sphere);

  // Corona: a camera-facing sprite. Brightness falls from the rim; streamers vary with the angle.
  const coronaScale = radius * 9;
  const corona = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const strength = uniform(1.0);
  corona.colorNode = Fn(() => {
    const q = uv().sub(0.5).mul(2); // -1..1
    const r = q.length().mul(coronaScale / 2 / radius); // in star radii
    const ang = atan(q.y, q.x);
    const streams = mx_fractal_noise_float(vec3(ang.cos().mul(2.2), ang.sin().mul(2.2), time.mul(0.16).sub(r.mul(0.35))), 3, 2.0, 0.5, 1.0);
    const rays = smoothstep(-0.25, 0.6, streams).mul(0.85).add(0.25);
    const fall = exp(r.sub(1).mul(-3.2)).mul(rays).add(exp(r.sub(1).mul(-1.1)).mul(0.03));
    const inside = smoothstep(0.92, 1.02, r);
    const col = mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.36, 0.14), smoothstep(1.0, 2.5, r));
    return vec4(col.mul(fall).mul(inside).mul(strength).mul(1.5), 1);
  })();
  const coronaSprite = new THREE.Sprite(corona);
  coronaSprite.scale.setScalar(coronaScale);
  coronaSprite.renderOrder = 1;
  group.add(coronaSprite);

  // The star lights the models (physical units, inverse-square falloff).
  const light = new THREE.PointLight(0xffd6a8, 9000, 0, 2);
  group.add(light);

  return { group, light, radius };
}
