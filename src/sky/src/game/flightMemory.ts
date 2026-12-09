// What stood before a flight began, to put back if the service refuses the flight (spec F001, clarification 10).

import type { Framing, ViewMemory } from './framing';
import type { ConstellationInfo, KnowledgeId } from './model';
import { positionsOf } from './placing';
import type { Spark } from './spark';
import type { Star, StarStore } from './stars';
import type { Vec3 } from './vec';

/** What a flight drew on the trail: a star made up for it, a thread of its own. */
export interface Drawn {
  readonly created: boolean;
  readonly threaded: boolean;
}

export interface Before {
  readonly at: KnowledgeId | null;
  readonly came: KnowledgeId | null;
  /** Where the spark was, `null` when it was not drawn. */
  readonly spark: Vec3 | null;
  readonly view: ViewMemory;
  /** The flight that put the author on `at`; 0 when «Назад» or an undone flight did. */
  readonly by: number;
}

/** Take what stands now: the star, the star came from, the flight that came there, the spark and the camera. */
export const remember = (
  at: KnowledgeId | null,
  came: KnowledgeId | null,
  by: number,
  spark: Spark,
  framing: Framing,
): Before => ({
  at,
  came,
  by,
  spark: spark.shown ? spark.position() : null,
  view: framing.remember(),
});

/** There was no star to return to (a fresh sky, a card): the spark and the camera are as they were. */
export const putBack = (before: Before, spark: Spark, framing: Framing): void => {
  if (before.spark === null) spark.hide();
  else spark.place(before.spark);
  framing.restore(before.view);
};

/**
 * Back to the star `at` (where the service has the author), or — with no such star on the sky — the spark
 * and the camera as they were before the flight. The star returned to, to be looked at again; `null` when
 * there is none.
 */
export const returnTo = (
  at: KnowledgeId | null,
  before: Before,
  stars: { get(id: KnowledgeId): Star | undefined },
  spark: Spark,
  framing: Framing,
): KnowledgeId | null => {
  const from = at === null ? undefined : stars.get(at);
  if (from === undefined) {
    putBack(before, spark, framing);
    return null;
  }
  spark.place(from.position);
  framing.star(from.position);
  return from.id;
};

/**
 * The sky entered with no trail yet (clarifications 6, 7): the traveller at the first star of the first
 * route, the camera at the last question's constellation, or over the whole sky when there are no
 * questions. The service gives the constellations in the order the questions were asked.
 */
export function placeStart(
  routes: readonly ConstellationInfo[],
  store: StarStore,
  spark: Spark,
  framing: Framing,
): void {
  const first = routes[0]?.steps[0];
  const start = first === undefined ? undefined : store.get(first);
  if (start !== undefined) spark.place(start.position);
  const last = routes.at(-1);
  if (last === undefined) framing.sky([]);
  else framing.constellation(positionsOf(store, last.steps));
}

/** The service landed on `landed` in place of `asked`: the spark and the camera move on if it stands elsewhere. */
export function moveOn(landed: Star, asked: Star, spark: Spark, store: StarStore, framing: Framing): void {
  if (landed.position === asked.position) return;
  spark.place(landed.position);
  store.kindle(landed.id);
  framing.star(landed.position);
}
