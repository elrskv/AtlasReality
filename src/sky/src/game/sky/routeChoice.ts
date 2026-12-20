// The route the author is walking (spec F001, clarification 20): the sky remembers it in the browser as
// the number of a question and a step. It is chosen when the author opens an answer, flies along a route
// step, or is carried to a new answer; a flight to the side does not reset it. «Дальше по маршруту» asks
// this memory first and falls back to the route the author came along, then to the last route going on.

import { signal } from '@preact/signals-core';
import type { ConstellationInfo, KnowledgeId, QuestionId } from '../core/model';

/** The remembered route: a question and the step of its route the author stands at (from 0). */
export interface RememberedRoute {
  readonly questionId: QuestionId;
  readonly step: number;
}

/** Where the remembered route is kept between page loads (`api/routeChoice.ts`). */
export interface RouteStore {
  load(): RememberedRoute | null;
  save(route: RememberedRoute): void;
  clear(): void;
}

/** Where a star stands on a route. */
interface Place {
  readonly route: ConstellationInfo;
  readonly index: number;
}

const continues = ({ route, index }: Place): boolean => index + 1 < route.steps.length;
const stepAfter = ({ route, index }: Place): KnowledgeId | null => route.steps[index + 1] ?? null;

/** Every place of star `at` on the routes, in the order the routes were given. */
const placesOf = (constellations: readonly ConstellationInfo[], at: KnowledgeId): Place[] =>
  constellations.flatMap((route) =>
    route.steps.flatMap((id, index) => (id === at ? [{ route, index }] : [])),
  );

/** The places whose step before is `from`: the author came to them along that step. */
const cameAlong =
  (from: KnowledgeId) =>
  ({ route, index }: Place): boolean =>
    route.steps[index - 1] === from;

/** The last given of the places a route goes on from, else the last given. */
const lastGoing = (places: readonly Place[]): Place | undefined =>
  places.filter(continues).at(-1) ?? places.at(-1);

export class RouteChoice {
  /** A signal: what is computed from the choice (the button, the labels) follows it. */
  private readonly kept = signal<RememberedRoute | null>(null);

  /** `store`: where the choice is kept between page loads; none, and it lives as long as the page. */
  constructor(private readonly store?: RouteStore) {}

  /** The remembered route, or `null` before the first choice. */
  get current(): RememberedRoute | null {
    return this.kept.value;
  }

  /** Remember the route of question `questionId`, the author standing at its step `step`. */
  choose(questionId: QuestionId, step: number): void {
    const route = { questionId, step };
    this.kept.value = route;
    this.store?.save(route);
  }

  /**
   * Take the route kept by the store, after a reload: kept only when the question is among the
   * `constellations` and has that step; otherwise forgotten, in the store too.
   *
   * Call it once, after the sky is read. A trial (`?dry`) page is no exception: its question is not on the
   * sky, so the route is forgotten, and the trial answer laid after it is opened at step 0 like any answer
   * (`answerOpened`), which chooses and saves its own route.
   */
  restore(constellations: readonly ConstellationInfo[]): void {
    const kept = this.store?.load() ?? null;
    if (kept === null) return;
    const route = constellations.find(({ questionId }) => questionId === kept.questionId);
    if (route !== undefined && kept.step < route.steps.length) {
      this.kept.value = kept;
      return;
    }
    this.kept.value = null;
    this.store?.clear();
  }

  /**
   * The next step on the route the author walks from `at`, `cameFrom` being the star before (or `null`).
   * `null` on the last step of the route chosen, or off routes. The route is `route(…)`'s.
   */
  next(
    constellations: readonly ConstellationInfo[],
    at: KnowledgeId,
    cameFrom: KnowledgeId | null,
  ): KnowledgeId | null {
    const place = this.placeOf(constellations, at, cameFrom);
    return place === undefined ? null : stepAfter(place);
  }

  /**
   * The route the author walks at `at`, `cameFrom` being the star before (or `null`); `null` off routes.
   * It is, in order: the remembered one when `at` stands on it; the route the author came along (`cameFrom`
   * is the step before `at`) — of several, the last given among those going on from here, else the last
   * given; the last given of the routes going on from `at`, else the last that holds it. The button and the
   * labels both ask this, so they always show the same route.
   */
  route(
    constellations: readonly ConstellationInfo[],
    at: KnowledgeId,
    cameFrom: KnowledgeId | null,
  ): ConstellationInfo | null {
    return this.placeOf(constellations, at, cameFrom)?.route ?? null;
  }

  private placeOf(
    constellations: readonly ConstellationInfo[],
    at: KnowledgeId,
    cameFrom: KnowledgeId | null,
  ): Place | undefined {
    const places = placesOf(constellations, at);
    const held = this.heldPlace(places);
    if (held !== undefined) return held;
    // Even when it ends here, a route the author came along decides: no button, not another route's step.
    const followed = cameFrom === null ? [] : places.filter(cameAlong(cameFrom));
    return lastGoing(followed.length > 0 ? followed : places);
  }

  /**
   * The route chosen by a flight from `from` to `to`, at the step arrived at; `null` when no route has that
   * step. Of the routes that have it: the remembered one (the place nearest its step when it repeats), else
   * the last given of those going on from `to`, else the last given. It is `placeOf`'s rule with `from` as
   * the star came from, so the choice and the button never disagree.
   */
  stepOnto(
    constellations: readonly ConstellationInfo[],
    from: KnowledgeId,
    to: KnowledgeId,
  ): RememberedRoute | null {
    const steps = placesOf(constellations, to).filter(cameAlong(from));
    const place = this.heldPlace(steps) ?? lastGoing(steps);
    return place === undefined ? null : { questionId: place.route.questionId, step: place.index };
  }

  /** The place of the star on the remembered route; the one nearest the remembered step if it repeats. */
  private heldPlace(places: readonly Place[]): Place | undefined {
    const route = this.kept.value;
    if (route === null) return undefined;
    const own = places.filter((place) => place.route.questionId === route.questionId);
    return own.reduce<Place | undefined>(
      (best, place) =>
        best === undefined || Math.abs(place.index - route.step) < Math.abs(best.index - route.step)
          ? place
          : best,
      undefined,
    );
  }
}
