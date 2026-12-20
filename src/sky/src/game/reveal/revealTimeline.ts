// The times of the answer reveal (F001 1.4, clarification 27). Pure numbers: how long the camera gathers
// the constellation, how fast the fog parts along the route, how long the approach takes.

/** Seconds the fog and the camera take to gather over the constellation. */
export const GATHER_SECONDS = 1;
/** Seconds of the fog parting at one star of the route. */
export const STEP_SECONDS = 0.5;
/** The longest the fog may take to part along a whole route; a longer route gets shorter equal steps. */
export const SPREAD_MAX_SECONDS = 4;
/** Seconds of the camera approach to the first star. */
export const APPROACH_SECONDS = 1;
/** With `?debug`: the fog parts along the route in this time, to be looked at. */
export const SLOW_SPREAD_SECONDS = 20;
/** The system's "reduce motion": the gather, the reveal and the approach together take this long. */
export const REDUCED_TOTAL_SECONDS = 0.5;

export interface TimelineOptions {
  /** `?debug`: the spread takes 20 s. Wins over `reduced`. */
  readonly slow?: boolean;
  /** `prefers-reduced-motion`: everything takes 0.5 s in all. */
  readonly reduced?: boolean;
}

export interface RevealTimeline {
  /** Stars of the route. */
  readonly steps: number;
  readonly gatherSeconds: number;
  readonly spreadSeconds: number;
  readonly approachSeconds: number;
  /** Seconds the fog takes to part at one star (equal for all). */
  readonly stepSeconds: number;
  /** Gather, spread and approach together. */
  readonly totalSeconds: number;
}

/** The times of a reveal of a route of `steps` stars. */
export function revealTimeline(steps: number, options: TimelineOptions = {}): RevealTimeline {
  const count = Math.max(0, Math.floor(steps));
  if (options.slow !== true && options.reduced === true) {
    const third = REDUCED_TOTAL_SECONDS / 3;
    return make(count, third, third, third);
  }
  const spread =
    options.slow === true ? SLOW_SPREAD_SECONDS : Math.min(SPREAD_MAX_SECONDS, count * STEP_SECONDS);
  return make(count, GATHER_SECONDS, count === 0 ? 0 : spread, APPROACH_SECONDS);
}

function make(steps: number, gather: number, spread: number, approach: number): RevealTimeline {
  return {
    steps,
    gatherSeconds: gather,
    spreadSeconds: spread,
    approachSeconds: approach,
    stepSeconds: steps === 0 ? 0 : spread / steps,
    totalSeconds: gather + spread + approach,
  };
}

/**
 * How many stars the front has passed `seconds` after the start of the reveal (the start of the gather):
 * 0 during the gather, then growing evenly to `steps`. Star `j` is passing while the front is between
 * `j` and `j + 1`. Never decreases with `seconds`.
 */
export function frontAt(timeline: RevealTimeline, seconds: number): number {
  if (timeline.stepSeconds <= 0) return seconds >= timeline.gatherSeconds ? timeline.steps : 0;
  const front = (seconds - timeline.gatherSeconds) / timeline.stepSeconds;
  return Math.min(timeline.steps, Math.max(0, front));
}
