// Which stars are named without the cursor (spec F001, item 9, clarification 25; §131): the current star,
// the star under the cursor, the stars of the route the author is on, and the ways of the current star.
// The set is chosen on events, not every frame; `LabelLayout` (`labelLayout.ts`) places it on the screen.

import type { ConstellationInfo, KnowledgeId, Way } from './model';
import type { QualityTier } from './quality';
import type { Star } from './stars';
import type { Vec3 } from './vec';
import type { Level } from './views';

/** Which labels come first where they would run into each other: the lower the number, the earlier. */
export const LabelKind = {
  /** The star the author stands at: always named. */
  Current: 0,
  /** The star under the cursor, or named by the first tap: its plate stands in place of a label. */
  Named: 1,
  /** A star of the route the author is on, by step. */
  Route: 2,
  /** A way of the current star, by how near it is on the screen. */
  Way: 3,
  /** A star whose card is being written, named by nothing above: it is named for its second line. */
  Writing: 4,
} as const;

export type LabelKindValue = (typeof LabelKind)[keyof typeof LabelKind];

/** One star that may be named: what to write, where it stands, and its rank. */
export interface LabelCandidate {
  readonly id: KnowledgeId;
  readonly name: string;
  /** The star's own position: the label follows it without a copy being made. */
  readonly position: Vec3;
  readonly kind: LabelKindValue;
  /** The step of a route star; `0` for the others. */
  readonly order: number;
  /** The second line under the name (spec F002): «пишется…», «путей нет…»; none when absent. */
  readonly note?: string;
}

/** What depends on the mode (clarification 12), not on the device. */
export interface LabelRules {
  /** How many ways are named at most; the rest are named by the cursor. */
  readonly maxWays: number;
  /** The size of a label, CSS pixels; the current star's is larger. */
  readonly fontPx: number;
  readonly currentPx: number;
}

export const LABEL_RULES: Readonly<Record<QualityTier, LabelRules>> = {
  full: { maxWays: 16, fontPx: 13, currentPx: 16 },
  simple: { maxWays: 6, fontPx: 12, currentPx: 15 },
};

/** How many candidates a set holds; a way past it is named by the cursor only. */
export const LABEL_CAPACITY = 128;

/** What the set is chosen from. */
export interface LabelInput {
  readonly level: Level;
  readonly standing: KnowledgeId | null;
  /** The name the service gave the current star; the sky's is used while `null`. */
  readonly standingName: string | null;
  readonly cameFrom: KnowledgeId | null;
  readonly hinted: KnowledgeId | null;
  readonly constellations: readonly ConstellationInfo[];
  /** The ways shown now (`WaysView.shown`). */
  readonly ways: readonly Way[];
  /** The second line of the stars that have one; a star with one and no other name is named last. */
  readonly notes?: ReadonlyMap<KnowledgeId, string>;
  readonly stars: { get(id: KnowledgeId): Star | undefined };
}

/**
 * The route the author is on at `current`: the one he came along (the star before is `cameFrom`), else the
 * last one that goes on from the star, else the last that holds it; `null` on no route. The same choice as
 * «дальше по маршруту» (`nextOnRoute`), so the stars named are the ones that button leads through.
 */
export function routeOf(
  constellations: readonly ConstellationInfo[],
  current: KnowledgeId,
  cameFrom: KnowledgeId | null,
): ConstellationInfo | null {
  const places = constellations.flatMap((c) =>
    c.steps.flatMap((id, i) => (id === current ? [{ c, i }] : [])),
  );
  const followed = cameFrom === null ? undefined : places.find(({ c, i }) => c.steps[i - 1] === cameFrom);
  const going = places.filter(({ c, i }) => i + 1 < c.steps.length).at(-1);
  return (followed ?? going ?? places.at(-1))?.c ?? null;
}

/** The stars to name, in the order of their kind; empty at the whole sky (clarification 25). */
export function labelCandidates(input: LabelInput): readonly LabelCandidate[] {
  const { standing, stars } = input;
  const current = standing === null ? undefined : stars.get(standing);
  if (input.level === 'sky' || standing === null || current === undefined) return [];
  const noteOf = (id: KnowledgeId): { note?: string } => {
    const note = input.notes?.get(id);
    return note === undefined ? {} : { note };
  };
  const set: LabelCandidate[] = [
    {
      id: standing,
      name: input.standingName ?? current.name,
      position: current.position,
      kind: LabelKind.Current,
      order: 0,
      ...noteOf(standing),
    },
  ];
  const taken = new Set<KnowledgeId>([standing]);
  const add = (id: KnowledgeId, kind: LabelKindValue, order: number, name?: string): void => {
    const star = stars.get(id);
    if (star === undefined || taken.has(id)) return;
    taken.add(id);
    set.push({ id, name: name ?? star.name, position: star.position, kind, order, ...noteOf(id) });
  };
  if (input.hinted !== null) add(input.hinted, LabelKind.Named, 0);
  const steps = routeOf(input.constellations, standing, input.cameFrom)?.steps ?? [];
  steps.forEach((id, step) => {
    add(id, LabelKind.Route, step);
  });
  for (const way of input.ways) add(way.to, LabelKind.Way, 0, way.name);
  // A star being written and named by nothing above is named last, for its second line.
  input.notes?.forEach((_note, id) => {
    add(id, LabelKind.Writing, set.length);
  });
  return set.slice(0, LABEL_CAPACITY);
}
