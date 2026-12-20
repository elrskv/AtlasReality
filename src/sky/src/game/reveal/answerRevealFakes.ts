// The fakes the tests of the answer reveal share: a stage, a veil and a store that only write down what was asked.

import { AnswerFog } from './answerFog';
import { AnswerReveal } from './answerReveal';
import type {
  FlightAnswer,
  FlightTiming,
  RevealFlight,
  RevealOptions,
  RevealRoute,
  RevealStage,
  StarVeil,
} from './answerReveal';
import type { AnswerStore, LastAnswer } from './lastAnswer';
import type { AnsweredQuestion, KnowledgeId, QuestionId } from '../core/model';
import type { Emergence, RevealEngine } from './revealEngine';
import type { Vec3 } from '../core/vec';

export interface Flown {
  readonly id: KnowledgeId;
  readonly timing: FlightTiming;
  readonly land: () => void;
  readonly answer: (value: FlightAnswer) => void;
}

export class FakeStage implements RevealStage {
  flying = false;
  cardOpen = false;
  standingAt: KnowledgeId | null = null;
  autoLand = true;
  places: readonly Vec3[] = [
    [0, 0, 0],
    [100, 0, 0],
    [200, 0, 0],
  ];
  readonly log: string[] = [];
  readonly framed: QuestionId[] = [];
  readonly laidFor: QuestionId[] = [];
  readonly flights: Flown[] = [];
  readonly looks: KnowledgeId[] = [];
  lays = 0;

  lay(questionId: QuestionId): readonly Vec3[] {
    this.lays += 1;
    this.laidFor.push(questionId);
    return this.places;
  }

  frameRoute(questionId: QuestionId, seconds: number): void {
    this.framed.push(questionId);
    this.log.push(`frame:${seconds.toFixed(3)}`);
  }

  flyTo(id: KnowledgeId, timing: FlightTiming): RevealFlight {
    let land = (): void => undefined;
    let answer: (value: FlightAnswer) => void = () => undefined;
    const arrived = new Promise<void>((resolve) => {
      land = resolve;
    });
    const answered = new Promise<FlightAnswer>((resolve) => {
      answer = resolve;
    });
    this.flights.push({ id, timing, land, answer });
    if (this.autoLand) land();
    return { arrived, answered };
  }

  lookAt(id: KnowledgeId): void {
    this.looks.push(id);
  }
}

export class FakeVeil implements StarVeil {
  readonly hidden = new Set<KnowledgeId>();
  readonly everHidden = new Set<KnowledgeId>();
  readonly order: KnowledgeId[] = [];
  veils = 0;

  veil(ids: readonly KnowledgeId[]): void {
    this.veils += 1;
    for (const id of ids) {
      this.hidden.add(id);
      this.everHidden.add(id);
    }
  }

  unveil(id: KnowledgeId): void {
    this.hidden.delete(id);
    this.order.push(id);
  }

  /** The veil lifted at once (`lift`), then settled step by step. */
  readonly lifts: { ids: readonly KnowledgeId[]; conceal: boolean }[] = [];
  readonly settled: KnowledgeId[] = [];

  lift(ids: readonly KnowledgeId[], conceal: boolean): void {
    this.lifts.push({ ids, conceal });
    for (const id of ids) this.hidden.delete(id);
  }

  settle(id: KnowledgeId): void {
    this.settled.push(id);
  }
}

/** The engine's side: writes down the fog shown or hidden and the moments set. */
export class FakeEngine implements RevealEngine {
  finishes = 0;
  readonly shown: boolean[] = [];
  readonly emerged: Emergence[] = [];

  fogShown(shown: boolean): void {
    this.shown.push(shown);
  }

  emerge(emergence: Emergence): void {
    this.emerged.push(emergence);
  }

  readonly held: (readonly (readonly [number, number])[])[] = [];

  hold(threads: readonly (readonly [number, number])[]): void {
    this.held.push(threads);
  }

  finish(): void {
    this.finishes += 1;
  }
}

export class FakeStore implements AnswerStore {
  record: LastAnswer | null = null;
  readonly saved: LastAnswer[] = [];
  load(): LastAnswer | null {
    return this.record;
  }
  save(record: LastAnswer): void {
    this.record = record;
    this.saved.push(record);
  }
  clear(): void {
    this.record = null;
  }
}

export const answerOf = (id: number): AnsweredQuestion => ({
  id,
  question: 'q',
  answer: 'a',
  verification: 'ai_created',
  route: [],
  next: [],
  askedAt: 0,
});

export const ANSWER = answerOf(7);

/** A route whose veiled list is asked for through a counter: it is read when the gather starts. */
export interface CountedRoute extends RevealRoute {
  asked: number;
}

export function routeOf(steps: readonly KnowledgeId[], veiled: readonly KnowledgeId[] = steps): CountedRoute {
  const route: CountedRoute = {
    steps,
    asked: 0,
    veiled: () => {
      route.asked += 1;
      return veiled;
    },
  };
  return route;
}

export const ROUTE = routeOf([10, 11, 12]);

export interface Setup {
  readonly stage: FakeStage;
  readonly fog: AnswerFog;
  readonly veil: FakeVeil;
  readonly store: FakeStore;
  readonly director: AnswerReveal;
}

export function setup(options: RevealOptions = {}): Setup {
  const stage = new FakeStage();
  const fog = new AnswerFog();
  const veil = new FakeVeil();
  const store = new FakeStore();
  const director = new AnswerReveal(stage, fog, veil, store, options);
  return { stage, fog, veil, store, director };
}

export async function flush(): Promise<void> {
  for (let i = 0; i < 4; i++) await Promise.resolve();
}

/** Runs the director for `seconds` in steps of a quarter second (exact in binary). */
export async function run(director: AnswerReveal, seconds: number, step = 0.25): Promise<void> {
  for (let t = 0; t < seconds; t += step) {
    director.advance(step);
    await flush();
  }
}

/** The answer has come and the sky has laid its route: both calls in a row. */
export function arrive(director: AnswerReveal, answer: AnsweredQuestion, route: RevealRoute): Promise<void> {
  director.received(answer);
  return director.laid(route);
}

export function track(promise: Promise<void>): { done: boolean } {
  const state = { done: false };
  void promise.then(() => {
    state.done = true;
  });
  return state;
}

export function only<T>(items: readonly T[]): T {
  const [first] = items;
  if (first === undefined || items.length !== 1)
    throw new Error(`expected one item, got ${String(items.length)}`);
  return first;
}
