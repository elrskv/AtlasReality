// The gas of the nebula as a 3D texture: density in red, hue (cold 0 → warm 1) in green, dust in blue. The full tier
// fills it with a compute shader on the GPU, the simple tier on the processor (task T09). Both draw the
// same kind of shape — a thick tilted sheet, torn by fractal noise and bent by a slow warp — from Perlin
// noise summed alike, but not the same gas: the processor's noise has its own table and a layer fewer to
// stay quick, and its threshold is higher, standing in for the curl that eats thin gas in the full tier.

import {
  clamp,
  dot,
  exp,
  Fn,
  instanceIndex,
  float,
  length,
  mx_fractal_noise_float,
  mx_fractal_noise_vec3,
  mx_noise_float,
  normalize,
  smoothstep,
  storageTexture3D,
  vec3,
  vec4,
} from 'three/tsl';
import {
  Data3DTexture,
  LinearFilter,
  RGBAFormat,
  Storage3DTexture,
  type Node,
  type Texture,
  type Renderer,
} from 'three/webgpu';
import { NEBULA } from './look';
import { PerlinNoise } from './noise';

/** The sheet's normal (before normalising) and how thin it is. */
const SHEET_NORMAL: readonly [number, number, number] = [0.3, 1, 0.45];
const SHEET_SHARPNESS = 3.2;
/** The gas fades out towards the box: from this distance from the centre to the edge (box half-sizes). */
const BALL_INNER = 0.5;
/** Warp: frequency (cycles per box) and reach (box units). */
const WARP_FREQUENCY = 1.3;
const WARP_REACH = 0.35;
/** Hue noise frequency, cycles per box. */
const HUE_FREQUENCY = 1.6;
const HUE_SHIFT = 11;
/** Hue noise is stretched this much around the middle, and leans this much from one side of the box to the
 * other, so one side is mostly teal and the other mostly rose (probe 021). */
const HUE_STRETCH = 1.8;
const HUE_LEAN = 0.4;
/** Dust (probe 021): finer than the gas, in its own noise, only where the gas envelope is. */
const DUST_FREQUENCY = 1.4;
const DUST_SHIFT = 12;
const DUST_OCTAVES = 3;
/** Noise above this is dust; the stretch makes the lanes dense and sharp. */
const DUST_THRESHOLD = 0.55;
const DUST_STRETCH = 4;
/** Fractal noise layers and their falloff; the processor's noise has a layer fewer and its own falloff. */
const OCTAVES = 5;
const CPU_OCTAVES = OCTAVES - 1;
const LACUNARITY = 2;
const GAIN = 0.6;
/** The warp's noise: its layers, and the offsets that make its three axes independent noises. */
const WARP_OCTAVES = 2;
const WARP_OFFSET_Y = 5;
const WARP_OFFSET_Z = 9;
/** Dense gas saturates: density is stretched by this before clamping. */
const DENSITY_STRETCH = 3.5;
/** Brings the fBm's typical range onto 0–1, on the GPU and on the processor alike. */
const NOISE_RANGE = { scale: 0.45, bias: 0.5 } as const;
/** Noise below this is empty space on the processor: above `NEBULA.threshold`, as the simple tier has no
 * curl to eat the thin gas, which otherwise veils the whole view (T50, by the shots beside probe 021). */
const CPU_THRESHOLD = 0.5;
const BYTE = 255;

/** The envelope of the gas at box point `q` (centred, −1…1): sheet × ball. */
function envelopeCpu(q: readonly [number, number, number]): number {
  const [nx, ny, nz] = SHEET_NORMAL;
  const length = Math.hypot(nx, ny, nz);
  const across = (q[0] * nx + q[1] * ny + q[2] * nz) / length;
  const ball = 1 - smooth(BALL_INNER, 1, Math.hypot(...q));
  return Math.exp(-across * across * SHEET_SHARPNESS) * ball;
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

const dustFrom = (noise: number, envelope: number): number =>
  Math.min(Math.max((noise - DUST_THRESHOLD) * DUST_STRETCH * envelope, 0), 1);

const densityFrom = (noise: number, envelope: number): number =>
  Math.min(Math.max(((noise * envelope - CPU_THRESHOLD) / (1 - CPU_THRESHOLD)) * DENSITY_STRETCH, 0), 1);

/** Fill a `size`³ volume on the processor (simple tier). */
export function volumeOnCpu(size: number): Texture {
  const noise = new PerlinNoise();
  const data = new Uint8Array(size * size * size * 4);
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const p = [(x + 0.5) / size, (y + 0.5) / size, (z + 0.5) / size] as const;
        const w = WARP_REACH;
        const f = WARP_FREQUENCY;
        const wx = noise.fractal(p[0] * f, p[1] * f, p[2] * f, WARP_OCTAVES) * w;
        const wy = noise.fractal(p[0] * f + WARP_OFFSET_Y, p[1] * f, p[2] * f, WARP_OCTAVES) * w;
        const wz = noise.fractal(p[0] * f, p[1] * f + WARP_OFFSET_Z, p[2] * f, WARP_OCTAVES) * w;
        const k = NEBULA.frequency;
        const n = noise.fractal((p[0] + wx) * k, (p[1] + wy) * k, (p[2] + wz) * k, CPU_OCTAVES, GAIN);
        const envelope = envelopeCpu([p[0] * 2 - 1, p[1] * 2 - 1, p[2] * 2 - 1]);
        const density = densityFrom(n * NOISE_RANGE.scale + NOISE_RANGE.bias, envelope);
        const hue = noise.noise(p[0] * HUE_FREQUENCY + HUE_SHIFT, p[1] * HUE_FREQUENCY, p[2] * HUE_FREQUENCY);
        const d = k * DUST_FREQUENCY;
        const grit = noise.fractal(p[0] * d + DUST_SHIFT, p[1] * d, p[2] * d, DUST_OCTAVES);
        const dust = dustFrom(grit * NOISE_RANGE.scale + NOISE_RANGE.bias, envelope);
        const tone = Math.min(Math.max(hue * HUE_STRETCH * 0.5 + 0.5 + (p[0] - 0.5) * HUE_LEAN, 0), 1);
        data.set([density * BYTE, tone * BYTE, dust * BYTE, BYTE], ((z * size + y) * size + x) * 4);
      }
  const texture = new Data3DTexture(data, size, size, size);
  texture.format = RGBAFormat;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The envelope on the GPU, for box point `p` (0…1): sheet × ball. */
function envelopeGpu(p: Node<'vec3'>): Node<'float'> {
  const q = p.mul(2).sub(1);
  const across = dot(q, normalize(vec3(...SHEET_NORMAL)));
  const sheet = exp(across.mul(across).mul(-SHEET_SHARPNESS));
  return sheet.mul(smoothstep(BALL_INNER, 1, length(q)).oneMinus());
}

/** Dust on the GPU, for box point `p` (0…1). */
function dustGpu(p: Node<'vec3'>): Node<'float'> {
  const grit = mx_fractal_noise_float(p.mul(NEBULA.frequency * DUST_FREQUENCY).add(DUST_SHIFT), DUST_OCTAVES);
  const n = grit.mul(NOISE_RANGE.scale).add(NOISE_RANGE.bias);
  return clamp(n.sub(DUST_THRESHOLD).mul(DUST_STRETCH).mul(envelopeGpu(p)), 0, 1);
}

/** The same density on the GPU, for box point `p` (0…1). */
function densityGpu(p: Node<'vec3'>): Node<'float'> {
  const warp = mx_fractal_noise_vec3(p.mul(WARP_FREQUENCY), WARP_OCTAVES).mul(WARP_REACH);
  const noise = mx_fractal_noise_float(p.add(warp).mul(NEBULA.frequency), OCTAVES, LACUNARITY, GAIN);
  const n = noise.mul(NOISE_RANGE.scale).add(NOISE_RANGE.bias);
  return clamp(
    n
      .mul(envelopeGpu(p))
      .sub(NEBULA.threshold)
      .div(1 - NEBULA.threshold)
      .mul(DENSITY_STRETCH),
    0,
    1,
  );
}

/** Fill a `size`³ volume with a compute shader (full tier). */
export async function volumeOnGpu(renderer: Renderer, size: number): Promise<Texture> {
  const texture = new Storage3DTexture(size, size, size);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  const fill = Fn(() => {
    const cell = vec3(
      float(instanceIndex.mod(size)),
      float(instanceIndex.div(size).mod(size)),
      float(instanceIndex.div(size * size)),
    );
    const p = cell.add(0.5).div(size);
    const lean = p.x.sub(0.5).mul(HUE_LEAN);
    const hue = clamp(
      mx_noise_float(p.mul(HUE_FREQUENCY).add(HUE_SHIFT))
        .mul(HUE_STRETCH * 0.5)
        .add(0.5)
        .add(lean),
      0,
      1,
    );
    storageTexture3D(texture, cell, vec4(densityGpu(p), hue, dustGpu(p), 1))
      .toWriteOnly()
      .toStack();
  });
  await renderer.computeAsync(fill().compute(size * size * size));
  return texture;
}
