// Tuning numbers of the engine: how the sky looks and how it is measured. One place, with units
// (frontend standard, section 4). The look is matched by eye against probes 015 (version 3) and 021;
// the numbers are the assistant's, the author judges the picture.

import type { Rgb } from '../../game/core/palette';
import type { QualityTier } from '../../game/core/quality';

export type { Rgb };

/** Colour of empty space behind everything, sRGB hex. */
export const SPACE_COLOUR = 0x02030a;

/** Field of view of the camera, degrees, vertical. */
export { FIELD_OF_VIEW_DEG } from '../../game/camera/views';

/** Near and far clipping planes, world units. */
export const NEAR_PLANE = 0.5;
export const FAR_PLANE = 20_000;

/** How often the frame meter reports, ms. */
export const METER_REPORT_MS = 500;

/** Weight of a new sample in the frame meter's running average, 0–1. */
export const METER_SMOOTHING = 0.1;

/**
 * The longest step the game advances in one frame, seconds. After a pause (a hidden tab, a sleeping phone)
 * the sky resumes where it was instead of jumping to the end of every motion.
 */
export const MAX_FRAME_SECONDS = 0.1;

export interface BloomLook {
  readonly strength: number;
  readonly radius: number;
  readonly threshold: number;
}

/** What a knowledge star is drawn as: a ball of triangles, or a flat disc whose shader paints the ball. */
export type StarBody = 'sphere' | 'disc';

/** What each quality tier can afford (spec F001, item 9: full ≤ 16.6 ms on the PC, simple ≤ 33 ms). */
export interface TierLook {
  /** Stars of the backdrop. */
  readonly backdropStars: number;
  /** Voxels along each side of the nebula volume. */
  readonly nebulaVoxels: number;
  /** Voxels along each side of the light volume (the star's light through the gas); 0 draws none. */
  readonly lightVoxels: number;
  /** Ray-marching steps through the nebula. */
  readonly nebulaSteps: number;
  /** Ray-marching steps through the answer's fog (clarification 27; the simple tier's are ten). */
  readonly fogSteps: number;
  /** Fine noise at the edges of the gas, where it curls. */
  readonly nebulaCurl: boolean;
  /** The gas's glow and absorption are multiplied by this: the simple tier's coarse volume blurs the gas into
   * thicker masses with no curl to thin them (chosen by the shots beside probe 021, T50). */
  readonly nebulaGain: number;
  /** MSAA samples of the scene pass; 0 turns MSAA off and FXAA on. */
  readonly msaaSamples: number;
  /** Whether the author's star lights the gas (the light volume needs compute shaders: WebGPU only). */
  readonly gasLight: boolean;
  /** Segments of a knowledge star's sphere, around. */
  readonly starSegments: number;
  /** Segments of the close-up star's sphere: it fills the view, so facets would show first on it. */
  readonly heroSegments: number;
  /** Bloom: strength, radius 0–1, and the HDR luminance it starts from. */
  readonly bloom: BloomLook;
  /** The highest device pixel ratio drawn (the stars' layer when `layered`): above it the cost grows and the eye gains little. */
  readonly maxPixelRatio: number;
  /**
   * Two layers (spec F001 1.4, clarification 28): the backdrop and the gas in a target of their own at
   * `backPixelRatio`, shown on the main scene by a background quad; the stars, halos, ribbons and labels over
   * it at `maxPixelRatio`. `false` draws one scene.
   */
  readonly layered: boolean;
  /** The pixel ratio of the back layer's target (never above the device's own). */
  readonly backPixelRatio: number;
  /** What a knowledge star is drawn as, the close-up star too. */
  readonly starBody: StarBody;
  /** Whether the ways of the current star carry running dashes; without them they are a still ribbon. */
  readonly linkDashes: boolean;
}

export const TIER_LOOK: Readonly<Record<QualityTier, TierLook>> = {
  // The numbers of probe 021's two tiers, which the author judged («само качество дотягивает», §69).
  full: {
    backdropStars: 400_000,
    nebulaVoxels: 192,
    lightVoxels: 128,
    nebulaSteps: 72,
    fogSteps: 24,
    nebulaCurl: true,
    nebulaGain: 1,
    msaaSamples: 4,
    gasLight: true,
    starSegments: 64,
    heroSegments: 64,
    bloom: { strength: 0.6, radius: 0.5, threshold: 0.85 },
    maxPixelRatio: 2,
    layered: false,
    backPixelRatio: 2,
    starBody: 'sphere',
    linkDashes: true,
  },
  simple: {
    backdropStars: 80_000,
    nebulaVoxels: 64,
    lightVoxels: 0,
    nebulaSteps: 26,
    fogSteps: 10,
    nebulaCurl: false,
    nebulaGain: 0.4,
    msaaSamples: 0,
    gasLight: false,
    starSegments: 32,
    heroSegments: 64,
    bloom: { strength: 0.6, radius: 0.5, threshold: 0.85 },
    // Variant D of probe 029 (§167): the gas at 1.25, the stars at the device's own density (3 on an iPhone).
    maxPixelRatio: 3,
    layered: true,
    backPixelRatio: 1.25,
    starBody: 'disc',
    linkDashes: false,
  },
};

/** Tone mapping exposure (ACES). */
export const EXPOSURE = 1.0;

/** Bloom of the full tier (the frame chain still reads it; the per-tier numbers are `TIER_LOOK[..].bloom`). */
export const BLOOM = TIER_LOOK.full.bloom;

/** The backdrop: a far sphere of stars; it does not turn (F001, clarification 5). */
export const BACKDROP = {
  /** Radius of the sphere, world units. */
  radius: 9_000,
  /** Star sizes, pixels: the faintest, growth with the square root of brightness, the largest. */
  minPixels: 1.2,
  pixelsPerShine: 0.9,
  maxPixels: 7,
  /** Share of stars gathered in the band of the galaxy (probe 021). */
  bandShare: 0.62,
  /** Half-height of the band over its circle, as the sine of the angle (probe 021). */
  bandWidth: 0.22,
  /** Tilt of the band about x and its roll about z, radians: it crosses the first view slantwise. */
  bandTilt: 0.12,
  bandRoll: 0.6,
  /** How fast (radians per second) and how deep (0–1) the stars twinkle. */
  twinkleSpeed: 1.7,
  twinkleDepth: 0.35,
} as const;

/** The nebula: a box of gas around the author's stars. */
export const NEBULA = {
  /** Side of the box, world units. */
  size: 2_400,
  /** Per box side of full gas: how bright it glows; how much the gas and the dust absorb. */
  glow: 12,
  absorb: 5,
  dustAbsorb: 16,
  /** Light volume (probe 022): steps from a voxel to the star; the optical depth is multiplied by
   * `shadowGain`; how much the gas's own glow depends on being lit (0–1); the share of the star's light
   * the dust scatters next to the gas, and its bluish tint; the forward lobe of the scattering
   * (Henyey-Greenstein g); the distance from the star (box units) between which the gas does not shade it;
   * after how many frames the volume is refreshed while the star stays put. */
  lightSteps: 56,
  /** With the light volume: the distance (box units) at which the star's light on the gas has halved, and
   * how bright it is next to the star. Gas farther out glows as without the light. */
  lightReach: 0.1,
  /** …and between these distances (box units, 360 and 600 world units) it fades out: gas beyond glows as
   * without the light. */
  lightFadeFrom: 0.15,
  lightEnd: 0.25,
  litStarlight: 1.6,
  shadowGain: 2,
  emitShadow: 0.55,
  dustScatter: 0.01,
  dustTint: [0.45, 0.6, 1.0] satisfies Rgb,
  forward: 0.35,
  lightBubbleNear: 0.009,
  lightBubbleFar: 0.04,
  relightFrames: 12,
  /** Base noise frequency, cycles per box. */
  frequency: 3.4,
  /** Noise below this is empty space; above it, gas. */
  threshold: 0.42,
  /** …the same in the volume the processor fills (simple tier): higher, as that tier has no curl to eat the
   * thin gas, which otherwise veils the whole view (T50, by the shots beside probe 021). */
  thresholdWithoutCurl: 0.5,
  /** Gas colours: the dense core; teal and rose of probe 021, blended by hue. */
  core: [0.9, 0.8, 0.95] satisfies Rgb,
  cold: [0.05, 0.36, 0.75] satisfies Rgb,
  warm: [0.75, 0.12, 0.4] satisfies Rgb,
  /** Drift of the gas, box units per second. */
  flow: 0.006,
  /** Fine noise at the edges: frequency (cycles per box) and how much of the gas it eats (0–1). */
  curlFrequency: 22,
  curlDepth: 0.9,
} as const;

/**
 * The answer's fog (F001 1.4, clarification 27): a small volume of gas around the parts the game keeps
 * (`game/answerFog.ts` has where it stands and how thick; these are how it is drawn). The noise and the
 * colours are the nebula's own volume and nodes, the tuning is the assistant's, judged by the picture.
 */
export const ANSWER_FOG = {
  /** World units of the nebula's volume the fog's noise repeats over (mirrored): finer than the nebula's box. */
  noiseSize: 150,
  /** How much of the fog's density the noise leaves at its thinnest, 0-1. */
  noiseFloor: 0.05,
  /** Optical depth per unit of density across a cloud's diameter: at full density the fog is about as thick. */
  extinction: 1.2,
  /** How bright the fog glows, per unit of its optical depth. */
  glow: 1.1,
  /** The fog's colour keeps this share of white over the gas's own cold and warm tones. */
  mist: 0.35,
  /** Room round the parts the box leaves, share of a part's radius: the soft outer third falls to nothing inside it. */
  boxMargin: 1.05,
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
  /** Luminance of a star the author has not visited, whatever its hue: its hottest cells stay under bloom. */
  dimBrightness: 0.42,
  /** How fast the plasma moves, noise units per second. */
  plasmaSpeed: 0.12,
} as const;

/**
 * Plasma colour by generality (game design, section 7; probe 015): particular knowledge burns orange,
 * general knowledge blue, with warm white between.
 */
export const STAR_TEMPERATURE = {
  particular: [1.0, 0.14, 0.02] satisfies Rgb,
  middle: [1.0, 0.36, 0.06] satisfies Rgb,
  general: [0.1, 0.28, 1.0] satisfies Rgb,
} as const;

/** The traveller: a spark at the current star that runs along the thread in a flight. */
export const TRAVELLER = {
  /** Size of the spark, world units; its colour (glows). */
  size: 9,
  colour: [2.2, 2.0, 1.6] satisfies Rgb,
  /** How fast it pulses, cycles per second, and how much (0–1). */
  pulseSpeed: 1.3,
  pulseDepth: 0.25,
} as const;

/** The colour of a constellation's route: a warm light (§132, probe 027). */
export const ROUTE_COLOUR: Rgb = [1.0, 0.72, 0.36];

/**
 * Link ribbons are quiet, under the stars (§127: «нити графов слишком отчетливые»): from `fadeFrom` world
 * units from the eye they fade, down to `farShare` of their light at `fadeTo` and beyond.
 */
export const THREAD = { fadeFrom: 250, fadeTo: 1_500, farShare: 0.35 } as const;

/**
 * The link ribbons (F001 1.3, clarification 26; numbers of probe 027). Widths are half-widths in world
 * units; gains are light added to the frame; shares are 0–1 of full light; falloffs are the exponent of a
 * Gaussian across the ribbon (the cross coordinate runs −1…1).
 */
export const LINK = {
  /** The least half-width on the screen, pixels: a ribbon is never thinner than twice this. */
  minHalfPixels: 1,
  /** Below this length of the sideways cross product the ribbon folds rather than divide by zero. */
  leastCross: 1e-6,
  wayHalfWidth: 1.3,
  routeHalfWidth: 1.2,
  /** How near (in slot numbers) a ribbon's slot must be to the glowing one; slots count from 0. */
  slotTolerance: 0.5,
  /** Share of white in the colour of a way: the star's own colour, softened (§139). */
  wayWhite: 0.3,
  /** The colour of a way to a star the sky has not loaded yet (§143): pale, near white; kept as it was by T63. */
  neutral: [0.75, 0.78, 0.85] satisfies Rgb,
  /** The filament of a way under the cursor. */
  hover: {
    gain: 1.8,
    /** Share of light left at the far end. */
    farShare: 0.25,
    glow: 0.55,
    glowFalloff: 6,
    core: 0.7,
    coreFalloff: 50,
    coreWhite: 0.45,
    shimmerSpeed: 1.3,
    shimmerAlong: 0.07,
    shimmerDepth: 0.12,
    shimmerPhase: Math.PI * 2,
  },
  /** The running dashes of the other ways. */
  dash: {
    falloff: 14,
    /** World units between dashes, and how fast they run (steps of the spacing per second). */
    spacing: 7,
    speed: 1.3,
    farShare: 0.15,
    gain: 0.75,
    white: 0.2,
    /** Share of light at the star, and the share of the way (0–1) where it is full. */
    nearShare: 0.35,
    nearReach: 0.2,
    /** Where a dash rises, begins to fall and is out, as shares of one spacing step at the base spacing. */
    rise: 0.15,
    fallFrom: 0.32,
    fallTo: 0.5,
  },
  /**
   * With many ways at the star (§136; how many is `CROWD_FROM` in the game): the numbers replace the dash's
   * `nearShare`, `nearReach`, `spacing`, `gain`.
   */
  crowd: { nearShare: 0.08, nearReach: 0.45, spacing: 14, gain: 0.5 },
  /** The still ribbon: the ways in the simple tier and the trail of the walked stars. */
  still: { falloff: 10, gain: 0.09 },
  /** The route of a question: a warm line with running lights. */
  route: {
    gain: 0.7,
    /** Share of light left at the far end of a step. */
    farShare: 0.8,
    glow: 0.45,
    glowFalloff: 6,
    core: 0.85,
    coreFalloff: 50,
    coreWhite: 0.5,
    /**
     * Lights: world units between them and steps of the spacing per second, their length and brightness:
     * calm (spec F001 1.4, clarification 26; probe 030, `?lights=calm`). Before: 26, 0.55, 5, 1.
     */
    spacing: 52,
    speed: 0.22,
    beadLength: 8,
    /** Where in its spacing step a light is brightest, as a share of the step. */
    beadAt: 0.5,
    beadGain: 0.45,
    beadFalloff: 2.5,
  },
} as const;

/**
 * The ring round a star whose card is being written (F002, clarification 12; probe 028, variant G). Sizes are in
 * star radii; gains are HDR light added to the frame (the bloom lifts it).
 */
export const WRITING_RING = {
  /** The sprite spans this many star radii from the star's centre to an edge: the ring starts at 3 and its glow needs room. */
  halfRadii: 3.8,
  /** The arc's body: thickness (star radii, the Gaussian's width), the soft glow round it and its share. */
  arcWidth: 0.03,
  arcGlowWidth: 0.12,
  arcGlow: 0.4,
  /** The arc's head (its leading end) tapers over this share of the circle, down to this share of the width. */
  arcTaper: 0.14,
  arcHeadWidth: 0.25,
  /** How bright, in HDR (the bloom lifts it): the arc, the shock ring, the sparks, the white glow. */
  arcGain: 1.9,
  shockGain: 2.2,
  sparkGain: 3.2,
  popGain: 0.9,
  /** The shock ring's width (star radii) at its start and how much wider it gets; the glow's falloff. */
  shockWidth: 0.05,
  shockSpread: 1.2,
  popFalloff: 3,
  /** A spark's size (star radii), how far each flies (star radii: nearest and the spread of the others), its jitter in its cell. */
  sparkSize: 0.075,
  sparkReachFrom: 2.2,
  sparkReachSpread: 0.9,
  sparkJitter: 0.5,
  /** The arc's colour (glows), and the white of the burst. */
  arcColour: [1.0, 0.72, 0.36] satisfies Rgb,
  flashWhite: [1.0, 0.93, 0.82] satisfies Rgb,
} as const;

/** The strain of a star whose card is being written (F002, clarification 12, 19; probe 028, variant G). */
export const STRAIN = {
  /** The halo's glow shivers by this share of itself at full strain. */
  haloJitter: 0.12,
  /** The rays' and the halo's flicker: unrelated frequencies (rad/s) so that it never settles into a beat. */
  flickerFast: 23.1,
  flickerSlow: 9.1,
  jitterFast: 31.7,
  jitterSlow: 7.3,
} as const;
