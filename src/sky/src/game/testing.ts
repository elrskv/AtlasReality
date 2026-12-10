// Test doubles for the game's ports. Only tests import this module.

import type { Card, CardLink, KnowledgeView, LinkFamily, SkySnapshot, StarInfo, Way } from './model';
import type { AtlasApi, Clock } from './ports';
import { fail, type Result } from './result';

/** A clock whose waits resolve at once and are counted. */
export class InstantClock implements Clock {
  time = 0;
  readonly waits: number[] = [];

  now(): number {
    return this.time;
  }

  wait(ms: number): Promise<void> {
    this.waits.push(ms);
    this.time += ms;
    return Promise.resolve();
  }
}

const notStubbed = <T>(): Promise<Result<T>> =>
  Promise.resolve(fail<T>('service', 'not stubbed in this test'));

/** An AtlasApi where every call fails unless a test overrides it. */
export function stubApi(overrides: Partial<AtlasApi> = {}): AtlasApi {
  return {
    sky: notStubbed,
    knowledge: notStubbed,
    ask: notStubbed,
    askNext: notStubbed,
    questions: notStubbed,
    question: notStubbed,
    trail: notStubbed,
    fly: notStubbed,
    back: notStubbed,
    writeCard: notStubbed,
    writeMore: notStubbed,
    ...overrides,
  };
}

export const emptySky: SkySnapshot = { constellations: [], stars: [], standingAt: null };

/** A star of the author's sky with `generality` = its number unless given. */
export const starInfo = (id: number, generality = id, visited = false): StarInfo => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality,
  visited,
});

/** A way to knowledge `to`. */
export const way = (to: number, family: LinkFamily | null = null): Way => ({
  to,
  name: `star ${String(to)}`,
  kind: null,
  family,
  label: family === null ? null : 'связано',
  claim: null,
  status: null,
});

/** A card with the fields a test does not care about filled in. */
export const cardOf = (links: readonly CardLink[] = [], overrides: Partial<Card> = {}): Card => ({
  description: 'text',
  verification: 'ai_created',
  check: 'none',
  extended: false,
  corrections: [],
  mentions: [],
  links,
  ...overrides,
});

/** Knowledge `id` as the service shows it on arrival. */
export const knowledgeView = (
  id: number,
  ways: readonly Way[] = [],
  card: Card | null = null,
): KnowledgeView => ({
  star: { id, name: `star ${String(id)}`, kind: null, largeArea: null, generality: id },
  origin: 'wikipedia',
  largeAreas: [],
  areaNodes: [],
  articleStart: null,
  ways,
  fogCount: 0,
  card,
  cardWriting: false,
  cardWritingP50Seconds: 8,
  trial: null,
});
