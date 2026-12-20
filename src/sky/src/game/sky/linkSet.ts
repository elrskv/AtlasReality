// How each link between stars is drawn (task T57; spec F001 1.3, clarification 26). `StarStore.threads()`
// decides which threads are on the sky; this decides the look of each: a step of a route (warm, with
// lights running), a way of the current star (a pale ribbon, a glow under the cursor), or a trail (a pale
// ribbon standing still). A pair of stars is drawn once; a route beats a way, a way beats a trail. Pure
// numbers: the engine turns the set into ribbon buffers when the set changes, never every frame.

import type { ConstellationInfo, KnowledgeId, Way } from '../core/model';
import type { Star, StarThread } from './stars';
import { distance, type Vec3 } from '../core/vec';

/** More ways than this at the current star and the dashes die down near it (clarification 26). */
export const CROWD_FROM = 20;

export type LinkKind = 'route' | 'way' | 'trail';

/** One link, from `from` to `to` — the way the ribbon runs and the lights or dashes move. */
export interface Link {
  readonly kind: LinkKind;
  readonly from: KnowledgeId;
  readonly to: KnowledgeId;
  readonly fromAt: Vec3;
  readonly toAt: Vec3;
  /**
   * The far end of a way, or the star a trail led to: the star whose generality colours the ribbon (§139);
   * `null` for a route, which has its own colour.
   */
  readonly neighbour: KnowledgeId | null;
  /**
   * The generality of `neighbour`; null for a route, and for a way star the sky has not loaded yet: such a
   * link is drawn neutral until the star loads (§143).
   */
  readonly generality: number | null;
  /** The number of a way for the glow under the cursor (see `LinkSet.places`); -1 when there is none. */
  readonly place: number;
  /** Where the running starts and ends, in world units: along a route from the first star of its constellation. */
  readonly flowFrom: number;
  readonly flowTo: number;
  /** A shift of the running, 0 to 1, the same for one knowledge: dashes of two ways do not march in step. */
  readonly phase: number;
}

/** The links on the sky and what the game derives from them. */
export interface LinkSet {
  readonly links: readonly Link[];
  /** More than `CROWD_FROM` ways are drawn as ways; ways drawn as routes do not count. */
  readonly crowded: boolean;
  /** The place of each way by the knowledge it leads to. */
  readonly places: ReadonlyMap<KnowledgeId, number>;
}

export interface LinkInput {
  /** `StarStore.threads()`: every thread whose both ends the sky shows. */
  readonly threads: readonly StarThread[];
  readonly star: (id: KnowledgeId) => Star | undefined;
  readonly constellations: readonly ConstellationInfo[];
  /** The current star; without it there are no ways. */
  readonly standingAt: KnowledgeId | null;
  /** The ways shown now (`WaysView.shown`). */
  readonly ways: readonly Way[];
}

const GOLDEN = 0.6180339887498949;

/** The shift of the running for knowledge `id`: the same every time, no `Math.random`. */
const phaseOf = (id: KnowledgeId): number => (Math.abs(id) * GOLDEN) % 1;

const pairKey = (a: KnowledgeId, b: KnowledgeId): string =>
  a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;

/** Decide the look of every thread of `input`. */
export function linkSet(input: LinkInput): LinkSet {
  const shown = new Set(input.threads.map((t) => pairKey(t.from, t.to)));
  const drawn = new Set<string>();
  const links: Link[] = [];
  routeLinks(input, shown, drawn, links);
  const places = new Map<KnowledgeId, number>();
  const wayTo = new Set(input.ways.map((w) => w.to));
  for (const thread of input.threads) {
    const key = pairKey(thread.from, thread.to);
    if (drawn.has(key)) continue;
    const link = otherLink(input, thread, wayTo, places.size);
    if (link === null) continue;
    drawn.add(key);
    if (link.kind === 'way') places.set(link.to, link.place);
    links.push(link);
  }
  return { links, crowded: places.size > CROWD_FROM, places };
}

/** The steps of every constellation whose thread is shown, in the order of the steps; a shared step once. */
function routeLinks(input: LinkInput, shown: ReadonlySet<string>, drawn: Set<string>, out: Link[]): void {
  for (const constellation of input.constellations) {
    let run = 0;
    constellation.steps.forEach((id, i) => {
      const previous = constellation.steps[i - 1];
      const a = previous === undefined ? undefined : input.star(previous);
      const b = input.star(id);
      if (previous === undefined || a === undefined || b === undefined) return;
      const length = distance(a.position, b.position);
      const key = pairKey(previous, id);
      if (previous !== id && shown.has(key) && !drawn.has(key)) {
        drawn.add(key);
        out.push(link('route', a, b, null, -1, [run, run + length]));
      }
      run += length;
    });
  }
}

/** A way of the current star or a trail for `thread`; `null` when the sky lacks a star of it. */
function otherLink(
  input: LinkInput,
  thread: StarThread,
  wayTo: ReadonlySet<KnowledgeId>,
  place: number,
): Link | null {
  const a = input.star(thread.from);
  const b = input.star(thread.to);
  if (a === undefined || b === undefined) return null;
  const standing = input.standingAt;
  const towards = standing === thread.to ? a : b;
  const isWay =
    standing !== null && (standing === thread.from || standing === thread.to) && wayTo.has(towards.id);
  if (!isWay) return link('trail', a, b, b, -1, [0, 0]);
  // A way always runs from the current star to its neighbour, however the thread is written.
  const [near, far] = standing === thread.from ? [a, b] : [b, a];
  return link('way', near, far, far, place, [0, distance(near.position, far.position)]);
}

function link(
  kind: LinkKind,
  from: Star,
  to: Star,
  neighbour: Star | null,
  place: number,
  [flowFrom, flowTo]: readonly [number, number],
): Link {
  return {
    kind,
    from: from.id,
    to: to.id,
    fromAt: from.position,
    toAt: to.position,
    neighbour: neighbour === null ? null : neighbour.id,
    generality: neighbour === null || neighbour.guessed === true ? null : neighbour.generality,
    place,
    flowFrom,
    flowTo,
    phase: phaseOf((neighbour ?? to).id),
  };
}
