// Value noise on the processor, for the simple tier's nebula: the same kind of shapes the GPU makes with
// MaterialX noise in the full tier, cheap enough to fill a small volume once at start.

import { seededRandom } from './random';

const TABLE_SIZE = 256;
const MASK = TABLE_SIZE - 1;

/** Each fractal layer is this many times finer and this many times weaker than the one before. */
const FRACTAL_LACUNARITY = 2;
const FRACTAL_GAIN = 0.5;

/** Smooth 3D value noise and its fractal sum, from a fixed seed. Values are in [-1, 1]. */
export class ValueNoise {
  private readonly values = new Float32Array(TABLE_SIZE);
  private readonly order = new Uint8Array(TABLE_SIZE * 2);

  constructor(seed: number) {
    const random = seededRandom(seed);
    for (let i = 0; i < TABLE_SIZE; i++) {
      this.values[i] = random() * 2 - 1;
      this.order[i] = i;
    }
    for (let i = TABLE_SIZE - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const swap = this.order[i] ?? 0;
      this.order[i] = this.order[j] ?? 0;
      this.order[j] = swap;
    }
    this.order.copyWithin(TABLE_SIZE, 0, TABLE_SIZE);
  }

  noise(x: number, y: number, z: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const u = fade(x - xi);
    const v = fade(y - yi);
    const w = fade(z - zi);
    const at = (dx: number, dy: number, dz: number): number => this.lattice(xi + dx, yi + dy, zi + dz);
    const x00 = lerp(at(0, 0, 0), at(1, 0, 0), u);
    const x10 = lerp(at(0, 1, 0), at(1, 1, 0), u);
    const x01 = lerp(at(0, 0, 1), at(1, 0, 1), u);
    const x11 = lerp(at(0, 1, 1), at(1, 1, 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
  }

  /** `octaves` layers, each twice as fine and half as strong, normalised to [-1, 1]. */
  fractal(x: number, y: number, z: number, octaves: number): number {
    let sum = 0;
    let amplitude = 1;
    let total = 0;
    let frequency = 1;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise(x * frequency, y * frequency, z * frequency) * amplitude;
      total += amplitude;
      amplitude *= FRACTAL_GAIN;
      frequency *= FRACTAL_LACUNARITY;
    }
    return sum / total;
  }

  private lattice(x: number, y: number, z: number): number {
    const a = this.order[(x & MASK) + (this.order[y & MASK] ?? 0)] ?? 0;
    return this.values[(this.order[a + (z & MASK)] ?? 0) & MASK] ?? 0;
  }
}

const fade = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
