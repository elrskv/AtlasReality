// Test doubles for the game's ports. Only tests import this module.

import type { Card, CardLink, KnowledgeView, LinkFamily, SkySnapshot, StarInfo, Way } from './model';
import type { AtlasApi, Clock, PageSight, WritingNote, WritingNotes, WritingOutcome } from './ports';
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

/** A clock that moves only when a test says so; waits resolve in order of their time. */
export class ManualClock implements Clock {
  time = 0;
  private readonly sleepers: { at: number; resolve: () => void }[] = [];

  now(): number {
    return this.time;
  }

  wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.sleepers.push({ at: this.time + ms, resolve }));
  }

  /** Moves `ms` forward, waking the waits as their time comes, letting the woken code run between them. */
  async advance(ms: number): Promise<void> {
    const end = this.time + ms;
    for (;;) {
      await flush();
      const due = this.sleepers.filter((s) => s.at <= end).sort((a, b) => a.at - b.at)[0];
      if (due === undefined) break;
      this.sleepers.splice(this.sleepers.indexOf(due), 1);
      this.time = Math.max(this.time, due.at);
      due.resolve();
    }
    this.time = end;
    await flush();
  }
}

/** Lets the pending promise callbacks run. */
export const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/** A page whose visibility a test sets. */
export class FakeSight implements PageSight {
  shown = true;
  private readonly listeners = new Set<() => void>();

  visible(): boolean {
    return this.shown;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(shown: boolean): void {
    this.shown = shown;
    for (const listener of [...this.listeners]) listener();
  }
}

/** Writing notes kept in memory. */
export class MemoryNotes implements WritingNotes {
  readonly held = new Map<number, WritingNote>();

  load(): readonly WritingNote[] {
    return [...this.held.values()];
  }

  save(note: WritingNote): void {
    this.held.set(note.id, note);
  }

  update(note: WritingNote): void {
    if (this.held.get(note.id)?.op === note.op) this.held.set(note.id, note);
  }

  remove(id: number, op: string): void {
    if (this.held.get(id)?.op === op) this.held.delete(id);
  }

  settle(note: WritingNote, outcome: WritingOutcome): void {
    this.update({ ...note, outcome });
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
    bySubmission: notStubbed,
    question: notStubbed,
    trail: notStubbed,
    fly: notStubbed,
    back: notStubbed,
    writeCard: notStubbed,
    writeMore: notStubbed,
    proposeLinks: notStubbed,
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
  confirmed: true,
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
  linksWriting: false,
  linksAsk: true,
  cardWritingP50Seconds: 8,
  trial: null,
});
