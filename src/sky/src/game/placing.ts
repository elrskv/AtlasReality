// Where the camera looks when it draws back, and the positions of stars by number. Split from the journey
// to keep it short; no behaviour of its own.

import type { Orbit } from './camera';
import { waysBatch } from './layout';
import type { BatchId } from './stars';
import type { ConstellationInfo, KnowledgeBasics, KnowledgeId, Way } from './model';
import type { Star, StarStore } from './stars';
import type { Vec3 } from './vec';
import { constellationOrbit, skyOrbit, type Level } from './views';

/** The positions of the stars `ids` that the sky shows. */
export function positionsOf(store: StarStore, ids: readonly KnowledgeId[]): Vec3[] {
  return ids.flatMap((id) => {
    const star = store.get(id);
    return star === undefined ? [] : [star.position];
  });
}

/** The view one distance back from `level`: from a star, its constellation; otherwise the whole sky. */
export function drawnBack(
  level: Level,
  at: KnowledgeId | null,
  routes: readonly ConstellationInfo[],
  store: StarStore,
  aspect: number,
): Orbit {
  if (level !== 'star') {
    return skyOrbit(
      store.all().map((s) => s.position),
      aspect,
    );
  }
  const route = routes.find((c) => at !== null && c.steps.includes(at));
  const around = route === undefined ? store.all().map((s) => s.position) : positionsOf(store, route.steps);
  return constellationOrbit(around, aspect);
}

/**
 * A star for `basics` beside `origin`, as a way would stand; `undefined` when there is no origin, nowhere
 * to stand it by. It is not put on the sky: the caller does that.
 */
export function placedNear(
  origin: Star | undefined,
  basics: KnowledgeBasics,
  store: StarStore,
): Star | undefined {
  if (origin === undefined) return undefined;
  const way = { to: basics.id, name: basics.name, kind: basics.kind, family: null, label: null };
  const taken = store.all().map((s) => s.position);
  const placed = waysBatch(origin, [way], () => undefined, taken).stars[0];
  return placed === undefined ? undefined : { ...placed, ...basics };
}

/**
 * Put `ways` of the star `basics` around it as batch `batch`, in place of what that batch showed. The old
 * page goes first, so the new ways do not dodge places that are about to be free. Nothing happens where
 * the sky does not show the star.
 */
export function putWays(
  store: StarStore,
  batch: BatchId,
  basics: KnowledgeBasics,
  ways: readonly Way[],
): void {
  const origin = store.get(basics.id);
  if (origin === undefined) return;
  store.remove(batch);
  const here: Star = { ...origin, ...basics };
  const taken = store.all().map((s) => s.position);
  const placed = waysBatch(here, ways, (id) => store.get(id), taken);
  store.put(batch, { stars: [here, ...placed.stars], threads: placed.threads });
}

/**
 * The name of the star of `id` as the sky has it, `''` when it has none. Read inside a computed, it follows
 * the sky: the star may be placed after the flight to it began.
 */
export function nameOnSky(store: StarStore, id: KnowledgeId | null): string {
  const sky = { revision: store.revision.value, name: id === null ? undefined : store.get(id)?.name };
  return sky.name ?? '';
}
