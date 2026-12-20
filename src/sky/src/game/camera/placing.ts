// Where the camera looks when it draws back, and the positions of stars by number. Split from the journey
// to keep it short; no behaviour of its own.

import type { Orbit } from './camera';
import { waysBatch } from './layout';
import type { Spark } from './spark';
import type { BatchId } from '../sky/stars';
import type {
  ConstellationInfo,
  KnowledgeBasics,
  KnowledgeId,
  KnownStar,
  LargeArea,
  Way,
} from '../core/model';
import { withLoaded, type Star, type StarStore } from '../sky/stars';
import type { Vec3 } from '../core/vec';
import { constellationOrbit, skyOrbit, type Level } from './views';

/** The positions of the stars `ids` that the sky shows. */
export function positionsOf(store: StarStore, ids: readonly KnowledgeId[]): Vec3[] {
  return ids.flatMap((id) => {
    const star = store.get(id);
    return star === undefined ? [] : [star.position];
  });
}

/** The traveller was nowhere (an empty sky) and a route is laid: it stands at the first star of the first route. */
export function standAtFirst(routes: readonly ConstellationInfo[], store: StarStore, spark: Spark): void {
  const first = routes[0]?.steps[0];
  const star = first === undefined || spark.shown ? undefined : store.get(first);
  if (star !== undefined) spark.place(star.position);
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

/** An origin that no knowledge has the number of: the place a star is put beside when there is no star. */
const NOWHERE = -1;

/**
 * A star for `basics` beside the place `origin`, as a way would stand. It is not put on the sky: the
 * caller does that. From a name only its generality is a stand-in; from a loaded knowledge it is its own.
 */
export function placedNear(
  origin: Vec3,
  basics: KnownStar | KnowledgeBasics,
  store: StarStore,
): Star | undefined {
  const way: Way = {
    to: basics.id,
    name: basics.name,
    kind: basics.kind,
    family: null,
    label: null,
    claim: null,
    status: null,
    confirmed: false,
  };
  const taken = store.all().map((s) => s.position);
  const here: Star = {
    ...basics,
    largeArea: null,
    generality: 0,
    id: NOWHERE,
    position: origin,
    visited: false,
  };
  const placed = waysBatch(here, [way], () => undefined, taken).stars[0];
  if (placed === undefined) return undefined;
  const star: Star = { ...placed, ...basics };
  return 'generality' in basics ? withLoaded(star, basics) : star;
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
  const here = withLoaded({ ...origin, ...basics }, basics);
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

/** The large area of the star of `id` as the sky has it, `null` when it has none; follows the sky like `nameOnSky`. */
export function areaOnSky(store: StarStore, id: KnowledgeId | null): LargeArea | null {
  const sky = { revision: store.revision.value, star: id === null ? undefined : store.get(id) };
  return sky.star?.largeArea ?? null;
}
