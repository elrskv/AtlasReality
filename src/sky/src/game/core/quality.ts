// Quality tiers (glossary: «режим качества»; ADR 0006, addendum 2). The sky draws `full` on WebGPU on a
// secure page (the PC at `localhost`) and `simple` on WebGL 2 on a page without a secure context (the phone
// at the home address over http), or when `?tier=simple` asks for it (constitution, article 26).

export type QualityTier = 'full' | 'simple';

/** The kind of frame chain: `hdr` as it is; `rgba8` — the simple tier's way out without half-float targets. */
export type FrameChainKind = 'hdr' | 'rgba8';

/** Why the tier was chosen: written to the console. */
export type TierReason = 'insecure-page' | 'asked' | 'secure-page';

export interface TierChoice {
  readonly tier: QualityTier;
  readonly reason: TierReason;
}

/**
 * The tier to draw with, chosen once before the video card is touched: `simple` for a page without a
 * secure context, `simple` when `?tier=simple` asks (it only lowers the tier, in the product build too),
 * `full` otherwise.
 */
export function chooseTier(page: {
  readonly secureContext: boolean;
  readonly requested: string | null;
}): TierChoice {
  if (!page.secureContext) return { tier: 'simple', reason: 'insecure-page' };
  if (page.requested === 'simple') return { tier: 'simple', reason: 'asked' };
  return { tier: 'full', reason: 'secure-page' };
}

/**
 * The frame chain of the simple tier: `hdr` when the WebGL 2 context can draw into half-float or float
 * targets (either colour extension), `rgba8` when it can not. `?chain=rgba8` forces `rgba8` to see it on a
 * PC, on the development server only: the product build ignores it.
 */
export function chainFor(
  grant: { readonly halfFloat: boolean; readonly float: boolean },
  page: { readonly requested: string | null; readonly development: boolean },
): FrameChainKind {
  if (page.development && page.requested === 'rgba8') return 'rgba8';
  return grant.halfFloat || grant.float ? 'hdr' : 'rgba8';
}

/** The same page with `?tier=simple`, as a `href`: the other parameters (`dry`, `meter`) stay. */
export function simpleTierUrl(search: string): string {
  const kept = search
    .replace(/^\?/, '')
    .split('&')
    .filter((part) => part !== '' && !part.startsWith('tier='));
  return `?${[...kept, 'tier=simple'].join('&')}`;
}
