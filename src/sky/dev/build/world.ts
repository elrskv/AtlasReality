// Probe 030 (dev server only, never in a build): the one fixed scene every build variant draws. A route of
// six knowledges (the answer to «Что такое энтропия?») and seven visited stars around it. Names are Russian
// (this is a dev page: the lint rule on interface text covers src/ only).

import type { KnowledgeKind } from '../../src/game/model';
import type { Vec3 } from '../../src/game/vec';

export interface Place {
  readonly name: string;
  readonly kind: KnowledgeKind;
  readonly generality: number;
  readonly at: Vec3;
}

/** The first star of the route: where the traveller stands when the constellation is built. */
export const FIRST_AT: Vec3 = [-130, -10, 20];

/** The route of the answer, in the order of the steps. */
export const ROUTE: readonly Place[] = [
  { name: 'Энергия', kind: 'concept', generality: 1500, at: FIRST_AT },
  { name: 'Работа', kind: 'concept', generality: 800, at: [-70, 38, -30] },
  { name: 'Тепловая машина', kind: 'artifact', generality: 150, at: [-5, 5, 35] },
  { name: 'Термодинамика', kind: 'concept', generality: 1100, at: [55, -35, -10] },
  { name: 'Энтропия', kind: 'concept', generality: 700, at: [115, 20, -45] },
  { name: 'Информация', kind: 'concept', generality: 1300, at: [165, 60, 15] },
];

/** Stars the author has visited, around the route. */
export const NEAR: readonly Place[] = [
  { name: 'Теплота', kind: 'concept', generality: 600, at: [-95, -55, -50] },
  { name: 'Температура', kind: 'concept', generality: 500, at: [20, 70, -60] },
  { name: 'Давление', kind: 'concept', generality: 400, at: [10, -80, 40] },
  { name: 'Масса', kind: 'concept', generality: 900, at: [-150, 50, -70] },
  { name: 'Физика', kind: 'overview', generality: 1800, at: [60, 95, 30] },
  { name: 'Время', kind: 'concept', generality: 1200, at: [140, -45, 60] },
  { name: 'Вселенная', kind: 'natural_object', generality: 1700, at: [200, -10, -80] },
];

/** The point the question was asked from: the stars of variant C rise out of it. */
export const ORIGIN: Vec3 = [0, 0, 0];

/** Steps of the route (the threads between its stars). */
export const STEPS = ROUTE.length - 1;

/** Pairs of visited stars (indices into `NEAR`) that a still trail joins. */
export const TRAILS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 4],
  [0, 2],
  [5, 6],
];

/** Star numbers: every run of the build gets its own, so a star kindles anew (the reveal book keeps old ones). */
export const routeId = (i: number, run: number): number => run * 1000 + 100 + i;
export const nearId = (j: number, run: number): number => run * 1000 + 200 + j;
