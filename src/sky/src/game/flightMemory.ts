// What stood before a flight began, to put back if the service refuses the flight (spec F001, clarification 10).

import type { Framing, ViewMemory } from './framing';
import type { KnowledgeId } from './model';
import type { Spark } from './spark';
import type { Vec3 } from './vec';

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
