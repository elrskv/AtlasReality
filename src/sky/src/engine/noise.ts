// Perlin noise on the processor, for the simple tier's nebula: the same kind of noise the GPU makes with
// MaterialX in the full tier, summed the same way, so both tiers draw gas of the same shape (task T50: value
// noise made shapeless blobs). Fills the small volume once at start.

import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

/** Each fractal layer is this many times finer than the one before. */
const FRACTAL_LACUNARITY = 2;
/** …and this many times weaker, unless the caller says otherwise (MaterialX's default). */
const FRACTAL_GAIN = 0.5;

/** 3D Perlin noise (about −1…1) and its fractal sum, not normalised: as MaterialX fBm on the GPU. */
export class PerlinNoise {
  private readonly perlin = new ImprovedNoise();

  noise(x: number, y: number, z: number): number {
    return this.perlin.noise(x, y, z);
  }

  fractal(x: number, y: number, z: number, octaves: number, gain = FRACTAL_GAIN): number {
    let sum = 0;
    let amplitude = 1;
    let frequency = 1;
    for (let i = 0; i < octaves; i++) {
      sum += this.perlin.noise(x * frequency, y * frequency, z * frequency) * amplitude;
      amplitude *= gain;
      frequency *= FRACTAL_LACUNARITY;
    }
    return sum;
  }
}
