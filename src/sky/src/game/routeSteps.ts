// What the author does moves the remembered route (spec F001, clarification 20; task T72): opening an
// answer chooses its route at step 0, and flying along a step of a route chooses the step arrived at. A
// flight to the side is no step of any route and leaves the choice as it is. The rules of which route a
// star is on are `RouteChoice`'s (`routeChoice.ts`); this module only says when it is told.

import { effect, untracked, type ReadonlySignal } from '@preact/signals-core';
import type { Constellations } from './asking';
import type { ConstellationInfo, KnowledgeId, QuestionId } from './model';
import type { RouteChoice } from './routeChoice';

/** The signals of the journey the route follows. */
export interface RouteSignals {
  readonly standingAt: ReadonlySignal<KnowledgeId | null>;
  readonly constellations: ReadonlySignal<readonly ConstellationInfo[]>;
}

/**
 * The author opens the answer of `questionId`: he stands at step 0 of its route. The hook of the transfer to
 * a new answer (T75) is this call: it carries the author to the first star and chooses the route there.
 */
export function answerOpened(choice: RouteChoice, questionId: QuestionId): void {
  choice.choose(questionId, 0);
}

/**
 * The author flew from `from` to `to`. When that is a step of a route, the route is chosen at the step
 * arrived at: the remembered route if the step is on it (the place nearest its step when it repeats), else
 * the last of the routes given. A flight that is no step changes nothing.
 */
export function flewAlong(
  choice: RouteChoice,
  routes: readonly ConstellationInfo[],
  from: KnowledgeId,
  to: KnowledgeId,
): void {
  const steps = routes.flatMap(({ questionId, steps: ids }) =>
    ids.flatMap((id, index) =>
      id === from && ids[index + 1] === to ? [{ questionId, step: index + 1 }] : [],
    ),
  );
  const held = choice.current;
  const own = held === null ? [] : steps.filter(({ questionId }) => questionId === held.questionId);
  const nearest =
    held === null ? undefined : own.sort((a, b) => gap(a.step, held.step) - gap(b.step, held.step))[0];
  const chosen = nearest ?? steps.at(-1);
  if (chosen !== undefined) choice.choose(chosen.questionId, chosen.step);
}

const gap = (a: number, b: number): number => Math.abs(a - b);

/**
 * Follow the author's flights: every move from one star to the next one of a route chooses that route. Runs
 * until the returned function is called. Moves that are not flights along a step (the first star of the sky, a
 * step back, a flight to the side) are no step and change nothing.
 */
export function watchFlights(choice: RouteChoice, signals: RouteSignals): () => void {
  let before = signals.standingAt.peek();
  return effect(() => {
    const now = signals.standingAt.value;
    const from = before;
    before = now;
    if (from === null || now === null || from === now) return;
    // The choice is written here, not followed: reading it must not make this effect depend on it.
    untracked(() => {
      flewAlong(choice, signals.constellations.value, from, now);
    });
  });
}

/** The port asking lays its answers by, which also chooses the route of the answer laid (`answerOpened`). */
export function choosingAnswers(choice: RouteChoice, sky: Constellations): Constellations {
  return {
    layRoute: (snapshot, questionId) => {
      sky.layRoute(snapshot, questionId);
      answerOpened(choice, questionId);
    },
  };
}
