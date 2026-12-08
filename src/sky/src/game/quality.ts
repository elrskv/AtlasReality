// Quality tiers (glossary: «режим качества»; ADR 0006): full on WebGPU, simple on WebGL 2.
// The tier is chosen by itself; `?tier=full|simple` overrides it for checking.

export type QualityTier = 'full' | 'simple';

/** What the browser can do, as the engine detected it. */
export interface GraphicsAbilities {
  readonly webgpu: boolean;
  readonly webgl2: boolean;
}

export type TierChoice =
  { readonly supported: true; readonly tier: QualityTier } | { readonly supported: false };

const isTier = (value: string | null): value is QualityTier => value === 'full' || value === 'simple';

/**
 * The tier to draw with. A requested tier is honoured when the browser can do it; `full` needs WebGPU,
 * `simple` needs WebGL 2. Without WebGL 2 the sky cannot be drawn at all.
 */
export function chooseTier(requested: string | null, abilities: GraphicsAbilities): TierChoice {
  if (!abilities.webgl2 && !abilities.webgpu) return { supported: false };
  const preferred: QualityTier = abilities.webgpu ? 'full' : 'simple';
  if (!isTier(requested)) return { supported: true, tier: preferred };
  if (requested === 'full' && !abilities.webgpu) return { supported: true, tier: 'simple' };
  if (requested === 'simple' && !abilities.webgl2) return { supported: true, tier: 'full' };
  return { supported: true, tier: requested };
}
