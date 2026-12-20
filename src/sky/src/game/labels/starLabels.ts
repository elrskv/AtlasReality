// Which stars are named without the cursor (spec F001, item 9, clarification 25; §131): the current star,
// the star under the cursor, the stars of the route the author is on, and the ways of the current star.
// The set is chosen on events, not every frame; `LabelLayout` (`labelLayout.ts`) places it on the screen.

import type { ConstellationInfo, KnowledgeId, KnowledgeView, Way } from '../core/model';
import type { QualityTier } from '../core/quality';
import type { RouteChoice } from '../sky/routeChoice';
import type { Star } from '../sky/stars';
import type { WayMarks } from './labels';
import type { Vec3 } from '../core/vec';
import type { Level } from '../camera/views';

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
  /** A way of the current star the AI proposed whose target is in the registry or the author's: «✓» before the name. */
  readonly confirmed?: true;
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
  /** The route the author walks, the one «дальше по маршруту» reads. */
  readonly choice: RouteChoice;
  /** The ways shown now (`WaysView.shown`). */
  readonly ways: readonly Way[];
  /** The second line of the stars that have one; a star with one and no other name is named last. */
  readonly notes?: ReadonlyMap<KnowledgeId, string>;
  /** The marks of a way, filled by the assembly (F002 1.2); without it no way is marked. */
  readonly marks?: WayMarks;
  /** The knowledge the `ways` came from (a show of another star has its own); the marks read it. */
  readonly waysOf?: KnowledgeView | null;
  readonly stars: { get(id: KnowledgeId): Star | undefined };
}

/**
 * The route the author is on at `current` (the star before is `cameFrom`); `null` on no route. It is
 * `choice`'s, the same that decides «дальше по маршруту», so the stars named are the ones that button leads
 * through (BUG-018).
 */
export function routeOf(
  constellations: readonly ConstellationInfo[],
  current: KnowledgeId,
  cameFrom: KnowledgeId | null,
  choice: RouteChoice,
): ConstellationInfo | null {
  return choice.route(constellations, current, cameFrom);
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
  // A confirmed way keeps its «✓» whatever else names the star (the standing star, a route star, the cursor's).
  const sure = new Set<KnowledgeId>();
  const waysOf = input.waysOf ?? null;
  if (input.marks !== undefined && waysOf !== null) {
    for (const way of input.ways) if (input.marks(waysOf, way).confirmed) sure.add(way.to);
  }
  const set: LabelCandidate[] = [
    {
      id: standing,
      name: input.standingName ?? current.name,
      position: current.position,
      kind: LabelKind.Current,
      order: 0,
      ...noteOf(standing),
      ...(sure.has(standing) ? { confirmed: true as const } : {}),
    },
  ];
  const taken = new Set<KnowledgeId>([standing]);
  const add = (id: KnowledgeId, kind: LabelKindValue, order: number, name?: string): void => {
    const star = stars.get(id);
    if (star === undefined || taken.has(id)) return;
    taken.add(id);
    set.push({
      id,
      name: name ?? star.name,
      position: star.position,
      kind,
      order,
      ...noteOf(id),
      ...(sure.has(id) ? { confirmed: true as const } : {}),
    });
  };
  if (input.hinted !== null) add(input.hinted, LabelKind.Named, 0);
  const steps = routeOf(input.constellations, standing, input.cameFrom, input.choice)?.steps ?? [];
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
