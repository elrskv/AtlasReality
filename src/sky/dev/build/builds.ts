// Probe 030: the four ways the constellation of an answer builds, each a pure function of the time since the
// build began: what every route star is doing, how far every thread has grown, where the traveller is, how far
// the gas has parted and where the camera stands. No three.js here; `sky.ts` draws what a frame says.
// See docs/probes/030-constellation-build.ru.md.

import { lerp, type Vec3 } from '../../src/game/vec';
import type { Pose } from '../phone/orbit';
import { clamp01, drifted, ease, fit, follow } from './framing';
import { FIRST_AT, NEAR, ORIGIN, ROUTE, STEPS } from './world';

export type Variant = 'a' | 'b' | 'c' | 'd';

/** A route star: not there (`hidden`), there but unvisited (`dim`, under the gas in D), or burning (`lit`). */
export type StarMode = 'hidden' | 'dim' | 'lit';

export interface RouteStar {
  readonly mode: StarMode;
  readonly at: Vec3;
}

export interface Frame {
  readonly stars: readonly RouteStar[];
  /** How far each thread (from star i to star i+1) has grown, 0 to 1. */
  readonly growth: readonly number[];
  /** The traveller, or null where it is not drawn. */
  readonly traveller: Vec3 | null;
  /** Where the front of the parting gas is, in steps of the route; null where there is no gas. */
  readonly gas: number | null;
  readonly camera: Pose;
  /** A star that lights now catches fire on the eye (a flash and a ring); false when the build was skipped. */
  readonly kindle: boolean;
  readonly done: boolean;
}

export interface Build {
  readonly name: string;
  readonly duration: number;
  /** The frame `seconds` into the build, for a screen of this `aspect`. */
  readonly at: (seconds: number, aspect: number) => Frame;
}

const PLACES: readonly Vec3[] = ROUTE.map((place) => place.at);
const ALL: readonly Vec3[] = [...PLACES, ...NEAR.map((place) => place.at)];
const THREADS = Array.from({ length: STEPS }, (_, i) => i);

function frame(parts: Omit<Frame, 'kindle' | 'done'>, done: boolean): Frame {
  return { ...parts, kindle: true, done };
}

/** The traveller stands at the first star once the build is over. */
const standing = (seconds: number, duration: number): Vec3 | null => (seconds >= duration ? FIRST_AT : null);

/** A: the stars kindle one by one, each thread drawn from the one before. */
const A_FIRST = 0.15;
const A_STEP = 0.6;
const A_THREAD_DELAY = 0.05;
const A_THREAD_TIME = 0.5;
const A_DURATION = 3.6;

function buildA(t: number, aspect: number): Frame {
  const kindledAt = (i: number): number => A_FIRST + i * A_STEP;
  return frame(
    {
      stars: PLACES.map((at, i) => ({ mode: t >= kindledAt(i) ? 'lit' : 'hidden', at })),
      growth: THREADS.map((i) => ease((t - kindledAt(i) - A_THREAD_DELAY) / A_THREAD_TIME)),
      traveller: standing(t, A_DURATION),
      gas: null,
      camera: drifted(fit(ALL, aspect), t),
    },
    t >= A_DURATION,
  );
}

/** B: a spark flies the route and lights each star; the thread trails behind it; the camera follows. */
const B_FIRST = 0.25;
const B_STEP = 0.45;
const B_FLIGHT_END = B_FIRST + STEPS * B_STEP;
const B_RETURN_FROM = B_FLIGHT_END + 0.15;
const B_RETURN_TO = 3.5;
const B_DURATION = 4;
const B_CLOSE = 260;

/** How far along the route the spark is, in steps: 0 before it starts, STEPS at the last star. */
const sparkRun = (t: number): number => clamp01((t - B_FIRST) / (B_STEP * STEPS)) * STEPS;

function sparkAt(t: number): Vec3 {
  if (t > B_FLIGHT_END) {
    const last = PLACES[STEPS] ?? FIRST_AT;
    return lerp(last, FIRST_AT, ease((t - B_RETURN_FROM) / (B_RETURN_TO - B_RETURN_FROM)));
  }
  const run = sparkRun(t);
  const step = Math.min(Math.floor(run), STEPS - 1);
  return lerp(PLACES[step] ?? FIRST_AT, PLACES[step + 1] ?? FIRST_AT, run - step);
}

function buildB(t: number, aspect: number): Frame {
  const spark = sparkAt(t);
  const camera = t < B_FLIGHT_END ? drifted(follow(spark, B_CLOSE), t) : drifted(fit(ALL, aspect), t);
  return frame(
    {
      stars: PLACES.map((at, i) => ({ mode: sparkRun(t) >= i && t >= B_FIRST ? 'lit' : 'hidden', at })),
      growth: THREADS.map((i) => clamp01(sparkRun(t) - i)),
      traveller: spark,
      gas: null,
      camera,
    },
    t >= B_DURATION,
  );
}

/** C: every star rises from the point of the question and drifts to its place; the threads grow together. */
const C_RISE = 2;
const C_THREAD_FROM = 0.35;
const C_THREAD_TIME = 1.65;
const C_DURATION = 2.4;

function buildC(t: number, aspect: number): Frame {
  const spread = ease(t / C_RISE);
  return frame(
    {
      stars: PLACES.map((at) => ({ mode: 'lit', at: lerp(ORIGIN, at, spread) })),
      growth: THREADS.map(() => ease((t - C_THREAD_FROM) / C_THREAD_TIME)),
      traveller: standing(t, C_DURATION),
      gas: null,
      camera: drifted(fit(ALL, aspect), t),
    },
    t >= C_DURATION,
  );
}

/** D: the constellation stands in place under the gas, which parts along the route star by star. */
const D_FRONT_FROM = -0.4;
const D_FRONT_SPEED = 2.1;
const D_STAR_LEAD = 0.1;
const D_THREAD_LAG = 0.1;
const D_THREAD_REACH = 0.9;
const D_DURATION = 3.4;

function buildD(t: number, aspect: number): Frame {
  const front = D_FRONT_FROM + D_FRONT_SPEED * t;
  return frame(
    {
      stars: PLACES.map((at, i) => ({ mode: front >= i - D_STAR_LEAD ? 'lit' : 'dim', at })),
      growth: THREADS.map((i) => clamp01((front - i - D_THREAD_LAG) / D_THREAD_REACH)),
      traveller: standing(t, D_DURATION),
      gas: front,
      camera: drifted(fit(ALL, aspect), t),
    },
    t >= D_DURATION,
  );
}

export const BUILDS: Readonly<Record<Variant, Build>> = {
  a: { name: 'А. Нить за нитью', duration: A_DURATION, at: buildA },
  b: { name: 'Б. Путешественник прокладывает', duration: B_DURATION, at: buildB },
  c: { name: 'В. Распускается', duration: C_DURATION, at: buildC },
  d: { name: 'Г. Из тумана', duration: D_DURATION, at: buildD },
};
