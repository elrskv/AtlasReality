// Probe 027 (dev server only): the made-up stars of one cluster and the links between them. A cluster is the
// star the player stands at, the stars its ways lead to, and a question's route of five stars through it.

import { starColour } from '../../src/engine/knowledgeStars';
import type { Rgb } from '../../src/engine/look';
import { seededRandom } from '../../src/engine/random';

export type Vec3 = readonly [number, number, number];

/** Radius of a cluster, world units: its farthest way star lies about this far from the current star. */
export const CLUSTER_RADIUS = 80;
/** How much of a way's colour is white: the hue of the neighbour, softened. */
const WHITENING = 0.3;

export interface Star {
  readonly name: string;
  readonly position: Vec3;
  readonly radius: number;
  /** The plasma's hue, by generality (orange to blue), linear 0-1. */
  readonly colour: Rgb;
}

export interface Cluster {
  readonly current: Star;
  readonly ways: readonly Star[];
  /** Five stars in route order; the third is the current star. */
  readonly route: readonly Star[];
}

/** One link between two stars, as the ribbon and the motes draw it. */
export interface LinkSpec {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly isRoute: boolean;
  /** The way's number among the ways (the hover picks by it); 0 for a route step. */
  readonly index: number;
  readonly colour: Rgb;
  /** Distance from the current star along the link, 0-1, at its start and at its end. */
  readonly fadeFrom: number;
  readonly fadeTo: number;
  /** Distance along the whole path in world units, at the start and the end: the coordinate the lights run on. */
  readonly flowFrom: number;
  readonly flowTo: number;
  readonly seed: number;
}

const NAMES: readonly string[] = [
  'Картография',
  'Навигация',
  'Астрономия',
  'Геодезия',
  'Топология',
  'Теория графов',
  'Кристаллография',
  'Эволюция',
  'Фотосинтез',
  'Тектоника плит',
  'Квантовая механика',
  'Электромагнетизм',
  'Термодинамика',
  'Энтропия',
  'Симметрия',
  'Фракталы',
  'Теория чисел',
  'Криптография',
  'Лингвистика',
  'Семиотика',
  'Герменевтика',
  'Этика',
  'Эпистемология',
  'Стоицизм',
  'Рационализм',
  'Диалектика',
  'Логика',
  'Риторика',
  'Археология',
  'Палеонтология',
  'Генетика',
  'Нейробиология',
  'Метаболизм',
  'Иммунитет',
  'Экология',
  'Климат',
  'Океанография',
  'Вулканология',
  'Метеорология',
  'Оптика',
  'Акустика',
  'Гравитация',
  'Относительность',
  'Космология',
  'Тёмная материя',
  'Чёрные дыры',
  'Планетология',
  'Спектроскопия',
  'Радиоактивность',
  'Химическая связь',
  'Полимеры',
  'Катализ',
  'Металлургия',
  'Книгопечатание',
  'Часы',
  'Календарь',
  'Математический анализ',
  'Вероятность',
  'Статистика',
  'Теория игр',
  'Кибернетика',
  'Информация',
  'Алгоритм',
  'Машинное обучение',
  'Сознание',
  'Память',
  'Язык жестов',
  'Музыкальный лад',
  'Гармония',
  'Архитектура',
  'Перспектива',
  'Типографика',
  'Мифология',
  'Шёлковый путь',
  'Торговля',
  'Денежное обращение',
  'Демография',
  'Урбанистика',
];

/** The route's five stars as shares of the cluster radius: the third is the current star. */
const ROUTE_AT: readonly Vec3[] = [
  [-0.98, -0.22, 0.15],
  [-0.52, 0.38, -0.18],
  [0, 0, 0],
  [0.58, -0.32, 0.2],
  [1.02, 0.18, -0.12],
];

const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A way star's place: a shell around the current star, flatter in depth, apart from the others. */
function place(random: () => number, taken: readonly Vec3[], apart: number, inner: number): Vec3 {
  for (let tries = 0; ; tries++) {
    const z = 2 * random() - 1;
    const angle = 2 * Math.PI * random();
    const across = Math.sqrt(1 - z * z);
    const r = CLUSTER_RADIUS * (inner + (1 - inner) * Math.sqrt(random()));
    const at: Vec3 = [across * Math.cos(angle) * r, across * Math.sin(angle) * r * 0.85, z * r * 0.55];
    const room = apart * Math.max(0.35, 1 - tries / 200);
    if (taken.every((other) => distance(at, other) > room)) return at;
  }
}

function makeStar(name: string, position: Vec3, radius: number, random: () => number): Star {
  const generality = 2000 * random() ** 2.2;
  return { name, position, radius, colour: starColour(generality) };
}

/** A cluster with `wayCount` ways; the same `seed` gives the same cluster. */
export function makeCluster(wayCount: number, seed: number): Cluster {
  const random = seededRandom(seed);
  const names = [...NAMES].sort(() => random() - 0.5);
  const next = (): string => names.pop() ?? 'Знание';
  const many = wayCount > 20;
  const route = ROUTE_AT.map((at, i): Star => {
    const position: Vec3 = [at[0] * CLUSTER_RADIUS, at[1] * CLUSTER_RADIUS, at[2] * CLUSTER_RADIUS];
    return makeStar(i === 2 ? 'Теория множеств' : next(), position, i === 2 ? 6 : 2.6 + random(), random);
  });
  const taken: Vec3[] = route.map((s) => s.position);
  const ways: Star[] = [];
  for (let i = 0; i < wayCount; i++) {
    const at = place(random, taken, many ? 15 : 24, many ? 0.35 : 0.55);
    taken.push(at);
    ways.push(makeStar(next(), at, (many ? 1.3 : 1.6) + (many ? 1.2 : 1.6) * random(), random));
  }
  const current = route[2];
  if (current === undefined) throw new Error('the route has no third star');
  return { current, ways, route };
}

const whiten = (c: Rgb): Rgb => [
  c[0] + (1 - c[0]) * WHITENING,
  c[1] + (1 - c[1]) * WHITENING,
  c[2] + (1 - c[2]) * WHITENING,
];

/** The links of a cluster: one per way from the current star, then the four steps of the route. */
export function makeLinks(cluster: Cluster, routeColour: Rgb): LinkSpec[] {
  const random = seededRandom(7);
  const links: LinkSpec[] = cluster.ways.map((way, index) => ({
    from: cluster.current.position,
    to: way.position,
    isRoute: false,
    index,
    colour: whiten(way.colour),
    fadeFrom: 0,
    fadeTo: 1,
    flowFrom: 0,
    flowTo: distance(cluster.current.position, way.position),
    seed: random(),
  }));
  let flow = 0;
  cluster.route.slice(1).forEach((star, step) => {
    const from = cluster.route[step]?.position ?? star.position;
    const length = distance(from, star.position);
    links.push({
      from,
      to: star.position,
      isRoute: true,
      index: 0,
      colour: routeColour,
      fadeFrom: Math.abs(step - 2) / 2,
      fadeTo: Math.abs(step + 1 - 2) / 2,
      flowFrom: flow,
      flowTo: flow + length,
      seed: 0,
    });
    flow += length;
  });
  return links;
}
