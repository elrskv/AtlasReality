// Test doubles for the game's ports. Only tests import this module.

import type { SkySnapshot } from './model';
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
    ...overrides,
  };
}

export const emptySky: SkySnapshot = { constellations: [], stars: [], standingAt: null };
