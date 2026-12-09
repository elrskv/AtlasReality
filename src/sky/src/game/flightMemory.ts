// What stood before a flight began, to put back if the service refuses the flight (spec F001, clarification 10).

import type { Framing, ViewMemory } from './framing';
import type { KnowledgeId } from './model';
import type { Spark } from './spark';
import type { Star } from './stars';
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
}

/** Take what stands now: the star, the star came from, the spark and the camera. */
export const remember = (
  at: KnowledgeId | null,
  came: KnowledgeId | null,
  spark: Spark,
  framing: Framing,
): Before => ({
  at,
  came,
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
