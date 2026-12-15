// Probe 029 (dev server only, never in a build): the one fixed scene every variant draws. Twelve knowledge
// stars: the current star, eight ways out of it and a route of the question that passes through it.
// Names are Russian (this is a dev page: the lint rule on interface text covers src/ only).

import { linkSet, type LinkSet } from '../../src/game/linkSet';
import type { ConstellationInfo, KnowledgeId, KnowledgeKind, LinkFamily, Way } from '../../src/game/model';
import type { Star, StarThread } from '../../src/game/stars';
import type { Vec3 } from '../../src/game/vec';

/** The star the author stands at. */
export const CURRENT: KnowledgeId = 1;

type Row = readonly [
  id: number,
  name: string,
  kind: KnowledgeKind,
  generality: number,
  at: Vec3,
  visited: boolean,
];

const ROWS: readonly Row[] = [
  [1, 'Энергия', 'concept', 1500, [0, 0, 0], true],
  [2, 'Тепловая энергия', 'concept', 400, [-70, 22, -30], true],
  [3, 'Закон сохранения энергии', 'concept', 900, [62, 35, -45], false],
  [4, 'Джеймс Джоуль', 'person', 60, [85, -18, 28], false],
  [5, 'Паровая машина', 'artifact', 120, [-48, -40, 52], false],
  [6, 'Термодинамика', 'concept', 1100, [18, -55, -72], true],
  [7, 'Энтропия', 'concept', 700, [-95, -10, 25], false],
  [8, 'Солнечная энергия', 'natural_object', 300, [30, 60, 60], false],
  [9, 'Промышленная революция', 'event', 200, [-30, 70, -20], false],
  [10, 'Работа', 'concept', 800, [-120, 30, -90], true],
  [11, 'Мощность', 'concept', 500, [110, -30, -100], false],
  [12, 'Калория', 'concept', 40, [140, 10, -150], false],
];

/** The eight ways out of the current star: the knowledge, its family and the caption of the link. */
const WAYS: readonly (readonly [to: number, family: LinkFamily, label: string])[] = [
  [2, 'structure', 'состоит из'],
  [3, 'cause', 'следует из'],
  [4, 'history', 'открыл'],
  [5, 'application', 'применяется в'],
  [6, 'explanation', 'объясняется в'],
  [7, 'kinship_dispute', 'родственно'],
  [8, 'cause', 'порождает'],
  [9, 'history', 'изменила'],
];

/** The question's route runs through the current star. */
const ROUTE: readonly KnowledgeId[] = [10, 1, 11, 12];

export const STARS: readonly Star[] = ROWS.map(([id, name, kind, generality, position, visited]) => ({
  id,
  name,
  kind,
  largeArea: null,
  generality,
  position,
  visited,
}));

export const WAY_LIST: readonly Way[] = WAYS.map(([to, family, label]) => {
  const star = STARS.find((s) => s.id === to);
  return { to, name: star?.name ?? '', kind: star?.kind ?? null, family, label, claim: null, status: null };
});

export function starOf(id: KnowledgeId): Star | undefined {
  return STARS.find((s) => s.id === id);
}

const THREADS: readonly StarThread[] = [
  ...WAYS.map(([to, family]): StarThread => ({ from: CURRENT, to, family })),
  ...ROUTE.slice(1).map((to, i): StarThread => ({ from: ROUTE[i] ?? CURRENT, to, family: null })),
];

const CONSTELLATIONS: readonly ConstellationInfo[] = [
  { questionId: 1, question: 'Что такое энергия?', steps: ROUTE },
];

/** The links of the scene, as the game would derive them. */
export function sceneLinks(): LinkSet {
  return linkSet({
    threads: THREADS,
    star: starOf,
    constellations: CONSTELLATIONS,
    standingAt: CURRENT,
    ways: WAY_LIST,
  });
}
