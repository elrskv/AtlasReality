// Tuning numbers of the engine: how the sky looks and how it is measured. One place, with units
// (frontend standard, section 4). The look is matched by eye against probes 015 (version 3) and 021;
// the numbers are the assistant's, the author judges the picture.

import type { LargeArea, LinkFamily } from '../game/model';
import type { QualityTier } from '../game/quality';

/** An RGB triple in linear space; values above 1 glow. */
export type Rgb = readonly [number, number, number];

/** Colour of empty space behind everything, sRGB hex. */
export const SPACE_COLOUR = 0x02030a;

/** Field of view of the camera, degrees, vertical. */
export const FIELD_OF_VIEW_DEG = 55;

/** Near and far clipping planes, world units. */
export const NEAR_PLANE = 0.5;
export const FAR_PLANE = 20_000;

/** The highest device pixel ratio drawn: above it the cost grows and the eye gains nothing. */
export const MAX_PIXEL_RATIO = 2;

/** How often the frame meter reports, ms. */
export const METER_REPORT_MS = 500;

/** Weight of a new sample in the frame meter's running average, 0–1. */
export const METER_SMOOTHING = 0.1;

/**
 * The longest step the game advances in one frame, seconds. After a pause (a hidden tab, a sleeping phone)
 * the sky resumes where it was instead of jumping to the end of every motion.
 */
export const MAX_FRAME_SECONDS = 0.1;

/** What each quality tier can afford (spec F001, item 9: full ≤ 16.6 ms on the PC, simple ≤ 33 ms). */
export interface TierLook {
  /** Stars of the backdrop. */
  readonly backdropStars: number;
  /** Voxels along each side of the nebula volume. */
  readonly nebulaVoxels: number;
  /** Ray-marching steps through the nebula. */
  readonly nebulaSteps: number;
  /** Fine noise at the edges of the gas, where it curls. */
  readonly nebulaCurl: boolean;
  /** MSAA samples of the scene pass; 0 turns MSAA off and FXAA on. */
  readonly msaaSamples: number;
  /** Segments of a knowledge star's sphere, around. */
  readonly starSegments: number;
}

export const TIER_LOOK: Readonly<Record<QualityTier, TierLook>> = {
  full: {
    backdropStars: 150_000,
    nebulaVoxels: 128,
    nebulaSteps: 64,
    nebulaCurl: true,
    msaaSamples: 4,
    starSegments: 48,
  },
  simple: {
    backdropStars: 40_000,
    nebulaVoxels: 48,
    nebulaSteps: 28,
    nebulaCurl: false,
    msaaSamples: 0,
    starSegments: 24,
  },
};

/** Tone mapping exposure (ACES). */
export const EXPOSURE = 1.0;

/** Bloom: strength, radius 0–1, and the HDR luminance it starts from. */
export const BLOOM = { strength: 0.6, radius: 0.5, threshold: 0.85 } as const;

/** The backdrop: a far sphere of stars that turns slowly. */
export const BACKDROP = {
  /** Radius of the sphere, world units. */
  radius: 9_000,
  /** Star sizes, pixels. */
  minPixels: 1.2,
  maxPixels: 4.5,
  /** Share of stars gathered in the band of the galaxy. */
  bandShare: 0.4,
  /** Spread of the band around its circle, radians. */
  bandWidth: 0.09,
  /** Tilt of the band against the horizon, radians. */
  bandTilt: 0.5,
  /** The slow turn of the sphere, radians per second. */
  turnSpeed: 0.004,
  /** How fast (radians per second) and how deep (0–1) the stars twinkle. */
  twinkleSpeed: 1.7,
  twinkleDepth: 0.35,
} as const;

/** The nebula: a box of gas around the author's stars. */
export const NEBULA = {
  /** Side of the box, world units. */
  size: 2_400,
  /** Opacity gathered per world unit of full gas: how quickly it hides what is behind. */
  thickness: 0.0012,
  /** Base noise frequency, cycles per box. */
  frequency: 3.4,
  /** Noise below this is empty space; above it, gas. */
  threshold: 0.42,
  /** Gas colours: the dense core, the thin cold edge, the warm wisps. */
  core: [0.95, 0.72, 0.95] satisfies Rgb,
  cold: [0.22, 0.45, 1.05] satisfies Rgb,
  warm: [0.95, 0.22, 0.58] satisfies Rgb,
  /** Drift of the gas, box units per second. */
  flow: 0.006,
  /** Fine noise at the edges: frequency (cycles per box) and how much of the gas it eats (0–1). */
  curlFrequency: 22,
  curlDepth: 0.9,
} as const;

/** Knowledge stars. */
export const KNOWLEDGE_STAR = {
  /** Radius by generality, world units. */
  minRadius: 3,
  maxRadius: 11,
  /** Generality at which the radius reaches its maximum (number of linking articles). */
  generalityForMax: 2_000,
  /** Halo around the sphere, in sphere radii. */
  haloRadii: 7,
  /** A star the author has not visited is this bright, 0–1. */
  dimBrightness: 0.22,
  /** How fast the plasma moves, noise units per second. */
  plasmaSpeed: 0.12,
} as const;

/** Plasma colour per large area. Hues are spread around the wheel. */
export const AREA_COLOURS: Readonly<Record<LargeArea, Rgb>> = {
  math: [0.45, 0.55, 1.0],
  physics: [0.3, 0.6, 1.0],
  chemistry: [0.25, 1.0, 0.6],
  space: [0.62, 0.42, 1.0],
  earth: [0.25, 0.75, 1.0],
  life: [0.4, 1.0, 0.3],
  medicine: [1.0, 0.35, 0.35],
  mind: [1.0, 0.35, 0.8],
  language: [1.0, 0.78, 0.3],
  tech: [1.0, 0.55, 0.2],
  society: [1.0, 0.62, 0.4],
  history: [1.0, 0.45, 0.15],
  military: [1.0, 0.25, 0.2],
  religion: [0.95, 0.75, 0.35],
  philosophy: [0.7, 0.45, 1.0],
  art: [1.0, 0.3, 0.55],
  sport: [0.55, 1.0, 0.35],
  everyday: [1.0, 0.82, 0.5],
};

/** A star with no known area: the plain white-gold of the sun. */
export const NO_AREA_COLOUR: Rgb = [1.0, 0.7, 0.35];

/** Thread colour per link family: one colour per family (game design, section 6). */
export const FAMILY_COLOURS: Readonly<Record<LinkFamily, Rgb>> = {
  structure: [0.45, 0.75, 1.0],
  cause: [1.0, 0.55, 0.35],
  explanation: [0.95, 0.9, 0.55],
  history: [0.85, 0.6, 1.0],
  application: [0.45, 1.0, 0.7],
  kinship_dispute: [1.0, 0.5, 0.8],
};

/** The thread of a constellation (a question's route). */
export const ROUTE_COLOUR: Rgb = [0.7, 0.78, 1.0];

/** Brightness of threads, 0–1. */
export const THREAD_BRIGHTNESS = 0.55;
