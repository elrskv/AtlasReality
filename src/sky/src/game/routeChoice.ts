// The route the author is walking (spec F001, clarification 20): the sky remembers it in the browser as
// the number of a question and a step. It is chosen when the author opens an answer, flies along a route
// step, or is carried to a new answer; a flight to the side does not reset it. «Дальше по маршруту» asks
// this memory first and falls back to the route the author came along, then to the last route going on.

import { signal } from '@preact/signals-core';
import type { ConstellationInfo, KnowledgeId, QuestionId } from './model';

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

export class RouteChoice {
  /** A signal: what is computed from the choice (the button, the labels) follows it. */
  private readonly kept = signal<RememberedRoute | null>(null);

  /** `dry`: the store is a dry page's, whose questions the sky does not list until the dry answer is adopted. */
  constructor(
    private readonly store?: RouteStore,
    private readonly dry = false,
  ) {}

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
   * Precondition: call it after the sky is read and after any dry answer is adopted and laid, so that the
   * list is complete. On a dry page a missing question is not forgotten (its answer may not be adopted yet):
   * nothing is remembered and the store is left as it is, for a later call.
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
    if (route === undefined && this.dry) return;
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
    const places = constellations.flatMap((route) =>
      route.steps.flatMap((id, index) => (id === at ? [{ route, index }] : [])),
    );
    const held = this.heldPlace(places);
    if (held !== undefined) return held;
    // Even when it ends here, a route the author came along decides: no button, not another route's step.
    const followed =
      cameFrom === null ? [] : places.filter(({ route, index }) => route.steps[index - 1] === cameFrom);
    const among = followed.length > 0 ? followed : places;
    return among.filter(continues).at(-1) ?? among.at(-1);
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
