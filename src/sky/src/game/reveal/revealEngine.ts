// What the director of the answer reveal needs of the engine (F001 1.4, clarification 27, plan item 10): the
// fog is shown or hidden, the stars and the threads of the route come out at moments set once when the
// reveal starts, and the engine's clock is the one those moments are told in. The engine draws; this
// port is all it has to give, so the director is tested with a fake.

import type { ConstellationInfo, KnowledgeId, QuestionId } from '../core/model';
import type { RevealTimeline } from './revealTimeline';

/** A star comes out `at` seconds from the start of the reveal (how long it takes is the engine's). */
export interface StarMoment {
  readonly id: KnowledgeId;
  readonly at: number;
}

/** The thread from `from` to `to` comes out `at` seconds from the start of the reveal, with the star of its step. */
export interface EdgeMoment {
  readonly from: KnowledgeId;
  readonly to: KnowledgeId;
  readonly at: number;
}

/** When the stars and the threads of one route come out; written when the route is laid, not in a frame. */
export interface Emergence {
  readonly stars: readonly StarMoment[];
  readonly edges: readonly EdgeMoment[];
}

export interface RevealEngine {
  /** The fog of the answer is drawn (`true`) or not at all (`false`); a hidden fog costs nothing. */
  fogShown(shown: boolean): void;
  /** The moments of the route about to be shown, in seconds from now: one unit on both sides. Replaces the last. */
  emerge(emergence: Emergence): void;
  /** These threads are not out yet (a reload mid-reveal): they stay out of sight until `emerge` or `finish`. */
  hold(threads: readonly (readonly [KnowledgeId, KnowledgeId])[]): void;
  /** The reveal ends early: whatever has not come out comes out now. */
  finish(): void;
}

/** A route as the schedule needs it. */
export interface ScheduledRoute {
  /** Every step of the route, in order. */
  readonly steps: readonly KnowledgeId[];
  /** The stars that are hidden until the fog reaches them. */
  readonly hidden: readonly KnowledgeId[];
  /** The threads of the route's steps the sky did not have before: pairs of neighbours of `steps`. */
  readonly fresh: readonly (readonly [KnowledgeId, KnowledgeId])[];
}

/**
 * The moments of a reveal that starts now (seconds from now): the star of step `j` and the thread that
 * leads to it come out when the front reaches `j`. A thread that is old (it was on the sky before) does not
 * come out at all, and neither does a star the sky showed already. The moment of a star that is hidden
 * is the one the director unveils it at, so that the engine and the veil never disagree.
 */
export function emergenceOf(route: ScheduledRoute, timeline: RevealTimeline): Emergence {
  const at = (step: number): number => timeBefore(timeline, step);
  const hidden = new Set(route.hidden);
  const stars: StarMoment[] = [];
  const seen = new Set<KnowledgeId>();
  route.steps.forEach((id, step) => {
    if (!hidden.has(id) || seen.has(id)) return;
    seen.add(id);
    stars.push({ id, at: at(step) });
  });
  const edges: EdgeMoment[] = [];
  for (const [from, to] of route.fresh) {
    const step = route.steps.findIndex(
      (id, i) => (id === to && route.steps[i - 1] === from) || (id === from && route.steps[i - 1] === to),
    );
    if (step >= 0) edges.push({ from, to, at: at(step) });
  }
  return { stars, edges };
}

/**
 * The threads of the route of `questionId` the sky did not have before: its pairs of neighbouring steps that no
 * other constellation has (in either direction). Visited stars or those of old constellations may be at both
 * ends of such a pair; the thread still comes out with its step (plan item 9). Each pair once.
 */
export function freshThreads(
  constellations: readonly ConstellationInfo[],
  questionId: QuestionId,
): readonly (readonly [KnowledgeId, KnowledgeId])[] {
  const key = (a: KnowledgeId, b: KnowledgeId): string =>
    a < b ? `${String(a)}>${String(b)}` : `${String(b)}>${String(a)}`;
  const old = new Set<string>();
  for (const other of constellations) {
    if (other.questionId === questionId) continue;
    other.steps.forEach((id, i) => {
      const before = other.steps[i - 1];
      if (before !== undefined) old.add(key(before, id));
    });
  }
  const route = constellations.find((c) => c.questionId === questionId)?.steps ?? [];
  const fresh = new Map<string, readonly [KnowledgeId, KnowledgeId]>();
  route.forEach((id, i) => {
    const before = route[i - 1];
    if (before === undefined || before === id || old.has(key(before, id))) return;
    // A thread walked twice keeps its first walk: its orientation and the step it comes out at.
    if (!fresh.has(key(before, id))) fresh.set(key(before, id), [before, id]);
  });
  return [...fresh.values()];
}

/** Seconds from the start of the reveal until the front reaches star `step`. */
const timeBefore = (timeline: RevealTimeline, step: number): number =>
  timeline.gatherSeconds + step * timeline.stepSeconds;
