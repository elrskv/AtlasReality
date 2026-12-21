// The writing indicator of a star (spec F002, clarification 12; numbers of probe 028, variant G): where the
// ring, the strain and the burst are at a given moment. Pure: the time is the page clock, so after a hidden tab
// or a reload (the press time is remembered) the ring stands where it should. `poseAt` writes into a struct
// and allocates nothing; the engine draws from the pose.

import type { LoaderSink } from '../core/ports';
import type { KnowledgeId } from '../core/model';

/** The ring starts this far from the star (in star radii) and closes on its surface. */
export const RING_FROM_RADIUS = 3;
export const RING_TO_RADIUS = 1.03;
/** The share of the way done at `RING_FAST_SHARE` of the median; the rest comes in the remaining time. */
export const RING_FAST_WAY = 0.95;
export const RING_FAST_SHARE = 0.9;
/** After closing the ring goes into the star in this many seconds. */
export const RING_INTO_STAR_SECONDS = 0.25;
/** An answer before the median closes the rest of the ring in this many seconds, then the burst. */
export const EARLY_CLOSE_SECONDS = 0.3;
/** The strain (ring closed, no answer): pulse in hertz; the core's extra brightness at the start and by the end. */
export const STRAIN_PULSE_HZ = 3;
export const STRAIN_CORE_START = 0.2;
export const STRAIN_CORE_END = 0.4;
export const STRAIN_CORE_RAMP_SECONDS = 6;
/** The rays flicker by this share of their brightness and length. */
export const STRAIN_RAYS_FLICKER = 0.25;
export const BURST_SECONDS = 0.4;
/** The shock ring of the burst runs between these radii (star radii), with easing. */
export const BURST_RING_FROM = 1.1;
export const BURST_RING_TO = 3;
export const BURST_SPARKS = 18;
/** The soft flash after the burst: strength 1 at the end of the burst, decaying like the reveal's flash. */
export const FLASH_DECAY = 8;
/** The flash counts as gone below this strength. */
export const FLASH_GONE = 0.01;
/** The ring and the strain go out in this many seconds on an error. */
export const ERROR_FADE_SECONDS = 0.4;
/** The median before the service has answered with one (the service's own number for a small sample). */
export const DEFAULT_P50_SECONDS = 8;

const FLASH_GONE_SECONDS = Math.log(1 / FLASH_GONE) / FLASH_DECAY;
const MS = 1000;

export type LoaderOutcome = 'none' | 'ready' | 'failed';

/**
 * One writing: when it was pressed, the median to walk by, and how it ended (`outcomeAt`, ms, when it did).
 * No median (`null`) is the wait for links: the strain at once, no ring, and the end has no burst.
 */
export interface LoaderTimeline {
  pressedAt: number;
  p50Seconds: number | null;
  outcome: LoaderOutcome;
  outcomeAt: number;
}

/** Where the indicator is: filled by `poseAt`, read by the engine. */
export class LoaderPose {
  /** The drawn share of the ring's circle, 0..1 (the same as the way done). */
  arc = 0;
  /** The ring's distance from the star, in star radii. */
  radius = RING_FROM_RADIUS;
  ringAlpha = 1;
  /** Strength of the strain 0..1 (it comes up in the time the ring goes into the star, goes out on an error). */
  strain = 0;
  /** Seconds since the ring closed (the phase of the pulse and the growth of the core). */
  strainTime = 0;
  /** The burst's progress 0..1 while it plays, -1 when it does not. */
  burst = -1;
  /** The soft flash's strength (1 at the end of the burst, decaying). */
  flash = 0;
  /** Nothing left to draw: the timeline can be dropped. */
  done = false;
}

/** The extra brightness of the core (share) at `strainTime`, before the strength is applied. */
export function strainCore(strainTime: number): number {
  const k = Math.min(Math.max(strainTime / STRAIN_CORE_RAMP_SECONDS, 0), 1);
  return STRAIN_CORE_START + (STRAIN_CORE_END - STRAIN_CORE_START) * k;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** The ring's way done (0..1) at `seconds` since the press, on a median of `p50` seconds, never past 1. */
function wayAt(seconds: number, p50: number): number {
  const fast = RING_FAST_SHARE * p50;
  if (seconds <= fast) return (RING_FAST_WAY * Math.max(seconds, 0)) / fast;
  return Math.min(RING_FAST_WAY + ((1 - RING_FAST_WAY) * (seconds - fast)) / (p50 - fast), 1);
}

/** The wait for links: the strain comes up from the press as a card's does, no ring; any end (answer or error) just lets the strain go. */
function linksPoseAt(timeline: LoaderTimeline, nowMs: number, into: LoaderPose): void {
  const ended = timeline.outcome !== 'none';
  const fade = ended ? clamp01((nowMs - timeline.outcomeAt) / (ERROR_FADE_SECONDS * MS)) : 0;
  into.arc = 0;
  into.radius = RING_FROM_RADIUS;
  into.ringAlpha = 0;
  const sincePress = Math.max((nowMs - timeline.pressedAt) / MS, 0);
  into.strain = clamp01(sincePress / RING_INTO_STAR_SECONDS) * (1 - fade);
  into.strainTime = sincePress;
  into.burst = -1;
  into.flash = 0;
  into.done = ended && fade >= 1;
}

/** The pose of `timeline` at page time `nowMs`; writes into `into` and allocates nothing. */
export function poseAt(timeline: LoaderTimeline, nowMs: number, into: LoaderPose): void {
  if (timeline.p50Seconds === null) {
    linksPoseAt(timeline, nowMs, into);
    return;
  }
  const p50 = timeline.p50Seconds > 0 ? timeline.p50Seconds : DEFAULT_P50_SECONDS;
  const closeAt = timeline.pressedAt + p50 * MS;
  const ready = timeline.outcome === 'ready';
  const failed = timeline.outcome === 'failed';
  const outcomeAt = timeline.outcomeAt;

  // The way: the median's course; an early answer closes the rest in EARLY_CLOSE_SECONDS.
  let closedAt = closeAt;
  let burstAt = Infinity;
  if (ready) {
    if (outcomeAt < closeAt) {
      closedAt = outcomeAt + EARLY_CLOSE_SECONDS * MS;
      burstAt = closedAt;
    } else {
      burstAt = outcomeAt;
    }
  }
  // An error freezes the ring and the strain where they were, then fades them.
  const at = failed && nowMs > outcomeAt ? outcomeAt : nowMs;
  let way: number;
  if (ready && outcomeAt < closeAt && at >= outcomeAt) {
    const from = wayAt((outcomeAt - timeline.pressedAt) / MS, p50);
    way = from + (1 - from) * clamp01((at - outcomeAt) / (EARLY_CLOSE_SECONDS * MS));
  } else {
    way = wayAt((at - timeline.pressedAt) / MS, p50);
  }
  const sinceClosed = (at - closedAt) / MS;
  into.arc = way;
  into.radius = RING_FROM_RADIUS + (RING_TO_RADIUS - RING_FROM_RADIUS) * way;
  let ringAlpha = 1 - clamp01(sinceClosed / RING_INTO_STAR_SECONDS);
  // Strain: from the closing, while there is no answer.
  const strainTime = Math.max((nowMs - closedAt) / MS, 0);
  let strain = nowMs < burstAt ? clamp01(sinceClosed / RING_INTO_STAR_SECONDS) : 0;
  if (failed && nowMs > outcomeAt) {
    const fade = 1 - clamp01((nowMs - outcomeAt) / (ERROR_FADE_SECONDS * MS));
    ringAlpha *= fade;
    strain *= fade;
  }
  into.ringAlpha = ringAlpha;
  into.strain = strain;
  into.strainTime = strainTime;

  // The burst, then the soft flash.
  const burstK = (nowMs - burstAt) / (BURST_SECONDS * MS);
  into.burst = burstK >= 0 && burstK < 1 ? burstK : -1;
  const afterBurst = (nowMs - burstAt) / MS - BURST_SECONDS;
  into.flash = afterBurst >= 0 ? Math.exp(-FLASH_DECAY * afterBurst) : 0;

  if (failed) into.done = nowMs >= outcomeAt + ERROR_FADE_SECONDS * MS;
  else if (ready) into.done = afterBurst >= FLASH_GONE_SECONDS;
  else into.done = false;
}

/** The writings under way, by knowledge; the engine reads them each frame and calls `prune`. */
export class CardLoaders implements LoaderSink {
  private readonly entries: { id: KnowledgeId; timeline: LoaderTimeline }[] = [];
  private readonly scratch = new LoaderPose();

  get count(): number {
    return this.entries.length;
  }

  idAt(i: number): KnowledgeId {
    return this.entry(i).id;
  }

  /** The pose of the i-th writing at `nowMs`, into `into`. */
  poseOf(i: number, nowMs: number, into: LoaderPose): void {
    poseAt(this.entry(i).timeline, nowMs, into);
  }

  /** `p50Seconds` null: the wait for links (the strain with no ring, a quiet end). */
  begin(id: KnowledgeId, pressedAt: number, p50Seconds: number | null): void {
    const timeline: LoaderTimeline = { pressedAt, p50Seconds, outcome: 'none', outcomeAt: 0 };
    const found = this.entries.find((e) => e.id === id);
    if (found) found.timeline = timeline;
    else this.entries.push({ id, timeline });
  }

  ready(id: KnowledgeId, atMs: number): void {
    this.end(id, 'ready', atMs);
  }

  failed(id: KnowledgeId, atMs: number): void {
    this.end(id, 'failed', atMs);
  }

  /** Drops the writings whose indicator is gone (the flash has died out, the error has faded). */
  prune(nowMs: number): void {
    let kept = 0;
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entry(i);
      poseAt(entry.timeline, nowMs, this.scratch);
      if (this.scratch.done) continue;
      this.entries[kept] = entry;
      kept += 1;
    }
    this.entries.length = kept;
  }

  private entry(i: number): { id: KnowledgeId; timeline: LoaderTimeline } {
    const entry = this.entries[i];
    if (entry === undefined) throw new RangeError(`No writing at ${String(i)}`);
    return entry;
  }

  private end(id: KnowledgeId, outcome: LoaderOutcome, atMs: number): void {
    const found = this.entries.find((e) => e.id === id);
    if (found?.timeline.outcome !== 'none') return;
    found.timeline.outcome = outcome;
    found.timeline.outcomeAt = atMs;
  }
}
