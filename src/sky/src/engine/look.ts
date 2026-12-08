// Tuning numbers of the engine: how the sky looks and how it is measured. One place, with units
// (frontend standard, section 4). The look is matched by eye against probes 015 (version 3) and 021.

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
