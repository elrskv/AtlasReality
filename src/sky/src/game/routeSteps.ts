// What the author does moves the remembered route (spec F001, clarification 20; task T72): opening an
// answer chooses its route at step 0, and flying along a step of a route chooses the step arrived at. A
// flight to the side is no step of any route and leaves the choice as it is. The rules of which route a
// star is on are `RouteChoice`'s (`routeChoice.ts`); this module only says when it is told.

import type { ReadonlySignal } from '@preact/signals-core';
import type { Constellations } from './asking';
import type { FlightEvents } from './flightEvents';
import type { ConstellationInfo, KnowledgeId, QuestionId } from './model';
import type { RouteChoice } from './routeChoice';

/** What the journey tells the route: its confirmed flights, and the routes of the sky they fly along. */
export interface RouteSource {
  readonly flights: FlightEvents;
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
 * arrived at, by the rule of `RouteChoice.stepOnto`: the remembered route if the step is on it, else the
 * last given of the routes going on from there. A flight that is no step changes nothing.
 */
export function flewAlong(
  choice: RouteChoice,
  routes: readonly ConstellationInfo[],
  from: KnowledgeId,
  to: KnowledgeId,
): void {
  const chosen = choice.stepOnto(routes, from, to);
  if (chosen !== null) choice.choose(chosen.questionId, chosen.step);
}

/**
 * Follow the author's flights: every flight the service confirmed from one star to the next one of a route
 * chooses that route. Runs until the returned function is called. What is no confirmed flight (the first star
 * of the sky, a step back, a flight the service refused, a flight to the side) changes nothing.
 */
export function watchFlights(choice: RouteChoice, source: RouteSource): () => void {
  return source.flights.listen(({ from, to }) => {
    flewAlong(choice, source.constellations.peek(), from, to);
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
