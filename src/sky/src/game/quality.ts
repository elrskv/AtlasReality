// Quality tiers (glossary: «режим качества»; ADR 0006). The sky draws on WebGPU only (constitution,
// article 26; ADR 0006, addendum 1): the product build always draws `full`. The `simple` tier on WebGL 2
// stays reachable on the dev server, by `?tier=simple`, until WebGPU is checked on the author's phone;
// then its code goes.

export type QualityTier = 'full' | 'simple';

/** The tier to draw with: `full`, except `?tier=simple` on the dev server (`production` false). */
export function tierFor(requested: string | null, production: boolean): QualityTier {
  return !production && requested === 'simple' ? 'simple' : 'full';
}
