// What stood before a flight began, to put back if the service refuses the flight (spec F001, clarification 10).

import type { CameraRig } from '../camera/camera';
import type { Framing, ViewMemory } from '../camera/framing';
import { skyBatch } from '../camera/layout';
import type { ConstellationInfo, KnowledgeId, KnowledgeView, KnownStar } from '../core/model';
import { placedNear, positionsOf, standAtFirst } from '../camera/placing';
import type { Spark } from '../camera/spark';
import type { Star, StarStore } from '../sky/stars';
import type { TrailCheck } from './trailCheck';
import type { Vec3 } from '../core/vec';

/** The trail knows where the author came from; the sky shows only where they stand. Failure is no matter. */
export async function learnTrail(
  check: TrailCheck,
  came: { value: KnowledgeId | null },
  at: KnowledgeId,
): Promise<void> {
  const trail = await check.entry(at);
  if (trail !== null) came.value = trail.cameFrom;
}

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
  view: ViewMemory = framing.remember(),
): Before => ({ at, came, by, spark: spark.shown ? spark.position() : null, view });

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

/**
 * A question was answered and its route is on the sky: the traveller stands at the first star when
 * standing nowhere, and the camera comes to the route, unless `busy` (the author is flying or reading a
 * card) or the route has nothing on the sky to look at: the route is then only laid.
 */
export function layRoute(
  routes: readonly ConstellationInfo[],
  questionId: number,
  at: { store: StarStore; spark: Spark; framing: Framing },
  standing: KnowledgeId | null,
  busy: boolean,
): void {
  const steps = routes.find((c) => c.questionId === questionId)?.steps ?? [];
  const positions = positionsOf(at.store, steps);
  if (standing === null) standAtFirst(routes, at.store, at.spark);
  // The camera is still gliding to a star the author flew to: it is not turned away from it.
  if (positions.length === 0 || busy || at.framing.gliding) return;
  at.framing.constellation(positions);
}

/** The star the trail stands at when the sky does not show it. */
const RESTORED_BATCH = 'restored';

/** The knowledge the trail stands at is not on the sky: its star is laid, the spark and the camera come to it. */
export function placeRestored(
  view: KnowledgeView,
  store: StarStore,
  spark: Spark,
  framing: Framing,
): Star | undefined {
  const lone = { constellations: [], stars: [{ ...view.star, visited: true }], standingAt: null };
  store.put(RESTORED_BATCH, skyBatch(lone));
  const star = store.get(view.star.id);
  if (star === undefined) return undefined;
  spark.place(star.position);
  framing.star(star.position);
  return star;
}

/**
 * A star for `basics` as a way would stand beside the first of the stars `near` that the sky shows, else the spark (when
 * drawn), else where the `camera` looks. `basics` may be a loaded knowledge: `placedNear` then
 * keeps its generality (§143).
 */
export function placeBeside(
  near: readonly (KnowledgeId | null)[],
  basics: KnownStar,
  store: StarStore,
  spark: Spark,
  camera: Pick<CameraRig, 'lookingAt'>,
): Star | undefined {
  const { x, y, z } = spark.at;
  const fallback: Vec3 = spark.shown ? [x, y, z] : camera.lookingAt();
  const stars = near.map((id) => (id === null ? undefined : store.get(id)));
  return placedNear(stars.find((s) => s !== undefined)?.position ?? fallback, basics, store);
}

/** The service landed on `landed` in place of `asked`: the spark and the camera move on if it stands elsewhere. */
export function moveOn(landed: Star, asked: Star, spark: Spark, store: StarStore, framing: Framing): void {
  if (landed.position === asked.position) return;
  spark.place(landed.position);
  store.kindle(landed.id);
  framing.star(landed.position);
}
