// Volumetric nebula, ray-marched per pixel as a post-processing node over the scene pass.
// The ray stops at the depth of the scene, so stars and models inside the cloud sit in it correctly.
// Density comes from a 3D noise texture made once (GPU compute, or CPU on WebGL 2); the gas is moved by a
// flow map and its edges billow under fine noise drifting through it.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, texture3D, screenUV, screenCoordinate, getViewPosition, Loop, If, Break,
  smoothstep, mix, exp, max, min, fract, dot, length, instanceIndex, textureStore, uvec3, sin, clamp,
  mx_noise_vec3, mx_fractal_noise_float, mx_noise_float, time, abs,
} from 'three/tsl';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

export const nebulaCenter = new THREE.Vector3(30, -20, -150);
export const nebulaHalf = new THREE.Vector3(460, 170, 360);

export function makeNebulaTexture(n: number): THREE.Data3DTexture {
  const perlin = new ImprovedNoise();
  const data = new Uint8Array(n * n * n * 4);
  const fbm = (x: number, y: number, z: number, oct: number) => {
    let a = 0.5, s = 0, f = 1;
    for (let o = 0; o < oct; o++) { s += a * perlin.noise(x * f, y * f, z * f); f *= 2.03; a *= 0.5; }
    return s;
  };
  let i = 0;
  for (let z = 0; z < n; z++) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const u = x / n - 0.5, v = y / n - 0.5, w = z / n - 0.5;
        const px = u * 5.2, py = v * 5.2, pz = w * 5.2;
        // Domain warp: wisps and filaments rather than blobs.
        const wx = fbm(px + 1.7, py + 9.2, pz + 3.1, 2);
        const wy = fbm(px + 8.3, py + 2.8, pz + 7.4, 2);
        const wz = fbm(px + 4.1, py + 6.6, pz + 1.3, 2);
        const qx = px + 1.6 * wx, qy = py + 1.6 * wy, qz = pz + 1.6 * wz;
        const base = fbm(qx, qy, qz, 4);
        // Envelope: a flattened, slightly bent ellipsoid that fades to nothing at the box walls.
        const bend = 0.12 * Math.sin(u * 6.0);
        const e = Math.sqrt((u * 2) ** 2 + ((v - bend) * 3.2) ** 2 + (w * 2.1) ** 2);
        const envelope = Math.max(0, 1 - e) ** 1.4;
        const density = Math.max(0, Math.min(1, (base * 1.9 + 0.5) * envelope * 1.6));
        const hue = Math.max(0, Math.min(1, 0.5 + fbm(qx * 0.5 + 5, qy * 0.5, qz * 0.5, 2) * 1.8 + u * 0.8));
        const dust = Math.max(0, Math.min(1, (fbm(px * 1.4 + 12, py * 1.4, pz * 1.4, 3) * 2.2 + 0.25) * envelope * 1.8));
        data[i++] = density * 255;
        data[i++] = hue * 255;
        data[i++] = dust * 255;
        data[i++] = 255;
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, n, n, n);
  tex.format = THREE.RGBAFormat;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The same volume made by a compute shader (WebGPU only): finer detail at 192³ in milliseconds,
 * plus ridged noise for bright filaments that the CPU version cannot afford.
 */
export function makeNebulaTextureGPU(renderer: THREE.WebGPURenderer, n: number): THREE.Texture {
  const tex = new THREE.Storage3DTexture(n, n, n);
  tex.generateMipmaps = false;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
  const fill = Fn(() => {
    const id = instanceIndex;
    const x = id.mod(n), y = id.div(n).mod(n), z = id.div(n * n);
    const uvw = vec3(x, y, z).add(0.5).div(n).sub(0.5);
    const p = uvw.mul(5.2);
    const warp = mx_noise_vec3(p.mul(0.8).add(3.1));
    const q = p.add(warp.mul(1.5));
    const base = mx_fractal_noise_float(q, 5, 2.03, 0.5, 0.5);
    const ridge = float(1).sub(mx_fractal_noise_float(q.mul(1.8).add(5.0), 4, 2.03, 0.5, 0.6).abs()).pow(5);
    const bend = sin(uvw.x.mul(6.0)).mul(0.12);
    const e = length(vec3(uvw.x.mul(2), uvw.y.sub(bend).mul(3.2), uvw.z.mul(2.1)));
    const env = max(float(1).sub(e), 0.0).pow(1.4);
    const density = clamp(base.mul(1.9).add(0.5).add(ridge.mul(0.55)).mul(env).mul(1.6), 0.0, 1.0);
    const hue = clamp(mx_fractal_noise_float(q.mul(0.5).add(5.0), 2, 2.0, 0.5, 0.5).mul(1.8).add(0.5).add(uvw.x.mul(0.8)), 0.0, 1.0);
    const dust = clamp(mx_fractal_noise_float(p.mul(1.4).add(12.0), 3, 2.0, 0.5, 0.5).mul(2.2).add(0.25).mul(env).mul(1.8), 0.0, 1.0);
    textureStore(tex, uvec3(x, y, z), vec4(density, hue, dust, 1.0));
  })().compute(n * n * n);
  renderer.compute(fill);
  return tex;
}

export interface NebulaControls {
  intensity: { value: number };
  [k: string]: unknown;
  update(camera: THREE.PerspectiveCamera): void;
}

/**
 * Returns a node: the scene colour seen through the nebula (scene * transmittance + in-scattered light).
 * sceneColor - colour texture node of the scene pass; viewZ - its view-space depth node.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function nebulaOver(sceneColor: any, viewZ: any, tex: THREE.Texture, steps: number, sunPos: THREE.Vector3, detail: boolean) {
  const projInv = uniform(new THREE.Matrix4());
  const camWorld = uniform(new THREE.Matrix4());
  const camPos = uniform(new THREE.Vector3());
  const intensity = uniform(1.0);
  const densLo = uniform(0.5);
  const densHi = uniform(1.0);
  const gasGain = uniform(0.016);
  const sunGain = uniform(0.012);
  const absorb = uniform(0.006);
  const dustAbsorb = uniform(0.03);
  const center = uniform(nebulaCenter.clone());
  const half = uniform(nebulaHalf.clone());
  const sun = uniform(sunPos.clone());
  const volume = texture3D(tex, null, 0);
  const flowSpeed = uniform(1.0);    // how fast the gas moves (0 stops it)
  const flowAmount = uniform(0.05);  // how far the gas is carried within one flow cycle, in box units
  const flowPeriod = uniform(18.0);  // seconds per flow cycle
  const detailAmount = uniform(0.12); // how strongly the fine noise eats into the cloud
  const detailScale = uniform(0.05); // its frequency in world units

  const node = Fn(() => {
    const tt = time.mul(flowSpeed);
    // Ray from the camera through this pixel, in world space.
    const farView = getViewPosition(screenUV, float(1.0), projInv);
    const dirView = farView.normalize();
    const dir = camWorld.mul(vec4(dirView, 0)).xyz.normalize().toVar();
    // Distance to the scene along the ray (opaque things stop the march; additive sprites do not write depth).
    const sceneT = viewZ.div(dirView.z).toVar();

    // Slab intersection with the nebula box.
    const o = camPos.sub(center);
    const inv = vec3(1).div(dir);
    const ta = half.negate().sub(o).mul(inv);
    const tb = half.sub(o).mul(inv);
    const tmin = min(ta, tb);
    const tmax = max(ta, tb);
    const t0 = max(max(tmin.x, tmin.y), max(tmin.z, 0.0)).toVar();
    const t1 = min(min(min(tmax.x, tmax.y), tmax.z), sceneT).toVar();

    const light = vec3(0).toVar();
    const trans = float(1).toVar();

    If(t1.greaterThan(t0), () => {
      const stepLen = t1.sub(t0).div(steps).toVar();
      // Interleaved gradient noise hides the banding of a fixed step count.
      const ign = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
      const t = t0.add(stepLen.mul(ign)).toVar();

      Loop(steps, () => {
        const p = camPos.add(dir.mul(t));
        const uvw = p.sub(center).div(half.mul(2)).add(0.5);
        // Flow map: the gas is carried along a smooth swirl. Two samples carried by phases half a cycle apart
        // are cross-faded, so the motion goes on forever without the volume tearing.
        const c = uvw.sub(0.5);
        const swirl = vec3(c.z.negate(), c.x.mul(0.15), c.x).mul(1.4)
          .add(vec3(sin(c.y.mul(7).add(1.3)), sin(c.z.mul(6).add(2.1)).mul(0.4), sin(c.x.mul(5).add(0.7))).mul(0.6));
        const ph0 = fract(tt.div(flowPeriod));
        const ph1 = fract(tt.div(flowPeriod).add(0.5));
        const w0 = float(1).sub(abs(ph0.mul(2).sub(1)));
        const sA = volume.sample(uvw.sub(swirl.mul(ph0.sub(0.5)).mul(flowAmount)));
        const sB = volume.sample(uvw.sub(swirl.mul(ph1.sub(0.5)).mul(flowAmount)));
        const s = mix(sB, sA, w0).toVar();
        // A bubble blown around the central star.
        const toSun = length(p.sub(sun));
        const bubble = smoothstep(22.0, 95.0, toSun);
        // Fine noise drifting through the gas erodes its edges, so they boil and fray (full tier only).
        // It is evaluated only where it can change the result: near the edge of the gas, not in empty space.
        const fine = float(0).toVar();
        if (detail) {
          If(s.r.greaterThan(densLo.sub(detailAmount.mul(1.2))).and(bubble.greaterThan(0.0)), () => {
            fine.assign(mx_noise_float(p.mul(detailScale).add(vec3(tt.mul(0.05), tt.mul(-0.035), tt.mul(0.04))))
              .add(mx_noise_float(p.mul(detailScale.mul(2.7)).add(vec3(tt.mul(-0.08), tt.mul(0.06), 0))).mul(0.5)));
          });
        }
        const dens = smoothstep(densLo, densHi, s.r.add(fine.mul(detailAmount))).mul(bubble);
        const dust = smoothstep(0.35, 0.9, s.b).mul(bubble);

        const teal = vec3(0.05, 0.36, 0.75);
        const rose = vec3(0.75, 0.12, 0.4);
        const gas = mix(teal, rose, clamp(s.g.add(fine.mul(0.25)), 0.0, 1.0));
        // Light of the central star falls off with distance and warms the gas near it.
        // The star's light breathes a little, and the glow ripples outward through the gas.
        const sunLight = float(2600).div(toSun.mul(toSun).add(500)).mul(sin(tt.mul(0.9).sub(toSun.mul(0.04))).mul(0.12).add(1));
        const warm = vec3(1.0, 0.62, 0.32);
        const emission = gas.mul(gasGain).add(warm.mul(sunLight).mul(sunGain)).mul(dens).mul(intensity);
        const sigma = dens.mul(absorb).add(dust.mul(dustAbsorb));

        light.addAssign(emission.mul(trans).mul(stepLen));
        trans.mulAssign(exp(sigma.mul(stepLen).negate()));
        t.addAssign(stepLen);
        If(trans.lessThan(0.015), () => { Break(); });
      });
    });

    return vec4(sceneColor.rgb.mul(trans).add(light), 1);
  })();

  const controls: NebulaControls = {
    intensity, densLo, densHi, gasGain, sunGain, absorb, dustAbsorb, flowSpeed, flowAmount, flowPeriod, detailAmount, detailScale,
    update(camera) {
      projInv.value.copy(camera.projectionMatrixInverse);
      camWorld.value.copy(camera.matrixWorld);
      camPos.value.setFromMatrixPosition(camera.matrixWorld);
    },
  };
  return { node, controls };
}
