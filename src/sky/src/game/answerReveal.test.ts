import { describe, expect, it } from 'vitest';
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
import type { AnsweredQuestion, KnowledgeId, QuestionId } from './model';
import type { Vec3 } from './vec';

interface Flown {
  readonly id: KnowledgeId;
  readonly timing: FlightTiming;
  readonly land: () => void;
  readonly answer: (value: FlightAnswer) => void;
}

class FakeStage implements RevealStage {
  flying = false;
  cardOpen = false;
  standingAt: KnowledgeId | null = null;
  autoLand = true;
  readonly log: string[] = [];
  readonly flights: Flown[] = [];
  readonly looks: KnowledgeId[] = [];
  lays = 0;

  lay(): readonly Vec3[] {
    this.lays += 1;
    return [
      [0, 0, 0],
      [100, 0, 0],
      [200, 0, 0],
    ];
  }

  frameRoute(questionId: QuestionId, seconds: number): void {
    expect(questionId).toBe(7);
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

class FakeVeil implements StarVeil {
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
}

class FakeStore implements AnswerStore {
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

const ANSWER: AnsweredQuestion = {
  id: 7,
  question: 'q',
  answer: 'a',
  verification: 'ai_created',
  route: [],
  next: [],
  askedAt: 0,
};
const ROUTE: RevealRoute = { steps: [10, 11, 12], veiled: [10, 11, 12] };

function setup(options: RevealOptions = {}) {
  const stage = new FakeStage();
  const fog = new AnswerFog();
  const veil = new FakeVeil();
  const store = new FakeStore();
  const director = new AnswerReveal(stage, fog, veil, store, options);
  return { stage, fog, veil, store, director };
}

/** Runs the director for `seconds` in steps of a quarter second (exact in binary). */
async function run(director: AnswerReveal, seconds: number, step = 0.25): Promise<void> {
  for (let t = 0; t < seconds; t += step) {
    director.advance(step);
    await flush();
  }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 4; i++) await Promise.resolve();
}

function track(promise: Promise<void>): { done: boolean } {
  const state = { done: false };
  void promise.then(() => {
    state.done = true;
  });
  return state;
}

function only<T>(items: readonly T[]): T {
  const [first] = items;
  if (first === undefined || items.length !== 1)
    throw new Error(`expected one item, got ${String(items.length)}`);
  return first;
}

describe('AnswerReveal: the normal flow', () => {
  it('waits, gathers, parts star by star, approaches and is done', async () => {
    const { stage, fog, veil, store, director } = setup();
    director.waiting([5, 5, 5]);
    expect(director.phase).toBe('waiting');
    expect(fog.state).toBe('waiting');

    const done = track(director.arrived(ANSWER, ROUTE));
    expect(store.record).toEqual({ questionId: 7, revealed: false });
    expect(director.phase).toBe('gather');
    expect(fog.state).toBe('revealing');
    expect([...veil.hidden]).toEqual([10, 11, 12]);
    expect(stage.log).toEqual(['frame:1.000']);

    await run(director, 1.25);
    expect(director.phase).toBe('parting');
    expect(veil.order).toEqual([10]);
    await run(director, 1);
    expect(veil.order).toEqual([10, 11, 12]);

    await run(director, 0.5);
    expect(director.phase).toBe('approach');
    expect(only(stage.flights)).toMatchObject({ id: 10, timing: { seconds: 1 } });
    expect(done.done).toBe(false);

    await run(director, 1);
    expect(director.phase).toBe('done');
    expect(done.done).toBe(true);
    expect(store.record).toEqual({ questionId: 7, revealed: true });
    expect(fog.state).toBe('done');
  });

  it('moves a late answer the same way, with no waiting before it', async () => {
    const { stage, director } = setup();
    const done = track(director.arrived(ANSWER, ROUTE));
    await run(director, 4);
    expect(done.done).toBe(true);
    expect(only(stage.flights).id).toBe(10);
  });

  it('keeps the whole answer in the record of a dry page', () => {
    const { store, director } = setup({ keepAnswer: true });
    void director.arrived(ANSWER, ROUTE);
    expect(store.record).toEqual({ questionId: 7, revealed: false, answer: ANSWER });
  });

  it('lays the route and the emergence once, however long it runs', async () => {
    const { stage, veil, director } = setup();
    void director.arrived(ANSWER, ROUTE);
    await run(director, 4);
    expect(stage.lays).toBe(1);
    expect(veil.veils).toBe(1);
  });

  it('is done when the camera has come, not when the service has answered', async () => {
    const { stage, store, director } = setup();
    stage.autoLand = false;
    const done = track(director.arrived(ANSWER, ROUTE));
    await run(director, 4);
    expect(director.phase).toBe('approach');
    expect(done.done).toBe(false);
    only(stage.flights).land();
    await flush();
    await run(director, 0.25);
    expect(done.done).toBe(true);
    expect(store.record?.revealed).toBe(true);
  });

  it('is not undone by a refusal or an unconfirmed flight after the arrival', async () => {
    for (const word of ['refused', 'unconfirmed'] as const) {
      const { stage, store, director } = setup();
      const done = track(director.arrived(ANSWER, ROUTE));
      await run(director, 4);
      only(stage.flights).answer(word);
      await run(director, 0.5);
      expect(director.phase).toBe('done');
      expect(done.done).toBe(true);
      expect(store.record?.revealed).toBe(true);
    }
  });
});

describe('AnswerReveal: held', () => {
  it.each([
    ['a flight', (s: FakeStage) => (s.flying = true), (s: FakeStage) => (s.flying = false)],
    ['an open card', (s: FakeStage) => (s.cardOpen = true), (s: FakeStage) => (s.cardOpen = false)],
  ])('waits during %s and goes on when it ends', async (_name, block, release) => {
    const { stage, veil, store, fog, director } = setup();
    director.waiting([0, 0, 0]);
    block(stage);
    void director.arrived(ANSWER, ROUTE);
    expect(director.phase).toBe('held');
    expect(store.record?.revealed).toBe(false);
    await run(director, 5);
    expect(director.phase).toBe('held');
    expect(veil.veils).toBe(0);
    expect(fog.state).toBe('waiting');
    release(stage);
    director.advance(0.25);
    expect(director.phase).toBe('gather');
    expect(veil.veils).toBe(1);
  });
});

describe('AnswerReveal: skip', () => {
  it('jumps from the gather and from the parting to the approach and ends the fog', async () => {
    for (const before of [0.5, 2]) {
      const { stage, fog, veil, director } = setup();
      void director.arrived(ANSWER, ROUTE);
      await run(director, before);
      expect(director.skip()).toBe(true);
      expect(director.phase).toBe('approach');
      expect(fog.state).toBe('done');
      expect(veil.hidden.size).toBe(0);
      expect(only(stage.flights).id).toBe(10);
    }
  });

  it('is nothing to skip while waiting, held, in the approach or done', async () => {
    const { stage, director } = setup();
    expect(director.skip()).toBe(false);
    director.waiting([0, 0, 0]);
    expect(director.skip()).toBe(false);
    stage.cardOpen = true;
    void director.arrived(ANSWER, ROUTE);
    expect(director.skip()).toBe(false);
    stage.cardOpen = false;
    await run(director, 3);
    expect(director.phase).toBe('approach');
    expect(director.skip()).toBe(false);
    await run(director, 2);
    expect(director.skip()).toBe(false);
  });

  it('still takes the approach time after a skip', async () => {
    const { director } = setup();
    void director.arrived(ANSWER, ROUTE);
    director.skip();
    await run(director, 0.5);
    expect(director.phase).toBe('approach');
    await run(director, 0.75);
    expect(director.phase).toBe('done');
  });
});

describe('AnswerReveal: the star where the traveller stands', () => {
  it('makes no flight, only the camera, and does not veil that star', async () => {
    const { stage, veil, director } = setup();
    stage.standingAt = 10;
    const done = track(director.arrived(ANSWER, ROUTE));
    await run(director, 4);
    expect(done.done).toBe(true);
    expect(stage.flights).toHaveLength(0);
    expect(stage.looks).toEqual([10]);
    expect(veil.everHidden.has(10)).toBe(false);
  });

  it('never veils the current star, wherever it is in the route', async () => {
    const { stage, veil, director } = setup();
    stage.standingAt = 11;
    void director.arrived(ANSWER, ROUTE);
    await run(director, 4);
    expect([...veil.everHidden].sort()).toEqual([10, 12]);
    expect(veil.order).not.toContain(11);
  });
});
