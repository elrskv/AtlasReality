// Where the camera looks when it draws back, and the positions of stars by number. Split from the journey
// to keep it short; no behaviour of its own.

import type { Orbit } from './camera';
import type { ConstellationInfo, KnowledgeId } from './model';
import type { StarStore } from './stars';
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
