import { describe, expect, it } from 'vitest';
import { AnswerFog } from './answerFog';
import { AnswerReveal } from './answerReveal';
import type {
  FlightTiming,
  RevealFlight,
  RevealOptions,
  RevealRoute,
  RevealStage,
  StarVeil,
} from './answerReveal';
import type { AnswerStore, LastAnswer } from './lastAnswer';
import type { AnsweredQuestion, KnowledgeId } from '../core/model';
import type { Vec3 } from '../core/vec';

/** A reload in the middle of a reveal, the failure branch and the timings: one fake page plays all three ports. */
const ANSWER: AnsweredQuestion = {
  id: 7,
  question: 'q',
  answer: 'a',
  verification: 'ai_created',
  route: [],
  next: [],
  askedAt: 0,
};
const ROUTE: RevealRoute = { steps: [10, 11], veiled: () => [10, 11] };

class Page implements RevealStage, StarVeil, AnswerStore {
  flying = false;
  cardOpen = false;
  standingAt: KnowledgeId | null;
  record: LastAnswer | null;
  lays = 0;
  saves = 0;
  veils = 0;
  readonly flights: KnowledgeId[] = [];
  readonly flightSeconds: number[] = [];
  readonly frames: number[] = [];
  readonly hidden = new Set<KnowledgeId>();

  constructor(standingAt: KnowledgeId | null, record: LastAnswer | null) {
    this.standingAt = standingAt;
    this.record = record;
  }

  lay(): readonly Vec3[] {
    this.lays += 1;
    return [
      [0, 0, 0],
      [100, 0, 0],
    ];
  }
  frameRoute(questionId: number, seconds: number): void {
    expect(questionId).toBe(7);
    this.frames.push(seconds);
  }
  flyTo(id: KnowledgeId, timing: FlightTiming): RevealFlight {
    this.flights.push(id);
    this.flightSeconds.push(timing.seconds);
    return { arrived: Promise.resolve(), answered: Promise.resolve('ok') };
  }
  lookAt(): void {}
  veil(ids: readonly KnowledgeId[]): void {
    this.veils += 1;
    for (const id of ids) this.hidden.add(id);
  }
  unveil(id: KnowledgeId): void {
    this.hidden.delete(id);
  }
  lift(ids: readonly KnowledgeId[]): void {
    for (const id of ids) this.hidden.delete(id);
  }
  settle(): void {}
  load(): LastAnswer | null {
    return this.record;
  }
  save(record: LastAnswer): void {
    this.saves += 1;
    this.record = record;
  }
  clear(): void {
    this.record = null;
  }
}

function make(page: Page, options: RevealOptions = {}): { director: AnswerReveal; fog: AnswerFog } {
  const fog = new AnswerFog();
  return { director: new AnswerReveal(page, fog, page, page, options), fog };
}

async function runFor(director: AnswerReveal, seconds: number, step = 0.25): Promise<void> {
  for (let t = 0; t < seconds; t += step) {
    director.advance(step);
    for (let i = 0; i < 4; i++) await Promise.resolve();
  }
}

describe('AnswerReveal: a reload with a received record', () => {
  it.each([
    ['received, not yet laid', { questionId: 7, revealed: false }],
    ['laid, not revealed', { questionId: 7, revealed: false, laid: true }],
  ])('restarts the reveal from a record %s and ends it with a revealed record', async (_name, record) => {
    const page = new Page(null, record);
    const { director } = make(page);
    expect(director.resume(ANSWER)).toBe(true);
    expect(director.phase).toBe('idle');
    expect(page.saves).toBe(0);
    let done = false;
    void director.laid(ROUTE).then(() => {
      done = true;
    });
    expect(page.record).toEqual({ questionId: 7, revealed: false, laid: true });
    expect(director.phase).toBe('gather');
    expect([...page.hidden]).toEqual([10, 11]);

    await runFor(director, 4);
    expect(done).toBe(true);
    expect(page.hidden.size).toBe(0);
    expect(page.flights).toEqual([10]);
    expect(page.record).toEqual({ questionId: 7, revealed: true });
  });

  it('shows nothing again when the record says revealed, is missing, or is of another question', () => {
    for (const record of [{ questionId: 7, revealed: true }, { questionId: 6, revealed: false }, null]) {
      const { director } = make(new Page(null, record));
      expect(director.resume(ANSWER)).toBe(false);
      expect(director.phase).toBe('idle');
    }
  });

  it('restarts a dry answer from its record, which holds the answer itself', async () => {
    const page = new Page(null, { questionId: 7, revealed: false, answer: ANSWER });
    const { director } = make(page, { keepAnswer: true });
    expect(director.resume(ANSWER)).toBe(true);
    void director.laid(ROUTE);
    expect(page.record).toEqual({ questionId: 7, revealed: false, laid: true, answer: ANSWER });
    await runFor(director, 4);
    expect(page.record).toEqual({ questionId: 7, revealed: true, answer: ANSWER });
  });

  it('does not send a flight to the star the trail already put the traveller at', async () => {
    const page = new Page(10, { questionId: 7, revealed: false });
    const { director } = make(page);
    expect(director.resume(ANSWER)).toBe(true);
    void director.laid(ROUTE);
    await runFor(director, 4);
    expect(page.flights).toEqual([]);
    expect(director.phase).toBe('done');
    expect(page.hidden.size).toBe(0);
  });
});

describe('AnswerReveal: no answer', () => {
  it('disperses the fog in a second and goes back to idle, with no stars', async () => {
    const page = new Page(null, null);
    const { director, fog } = make(page);
    director.waiting([0, 0, 0]);
    await runFor(director, 1);
    expect(fog.shown).toBe(true);
    director.failed();
    expect(director.phase).toBe('dispersing');
    await runFor(director, 0.5);
    expect(director.phase).toBe('dispersing');
    await runFor(director, 0.75);
    expect(director.phase).toBe('idle');
    expect(fog.shown).toBe(false);
    expect(fog.state).toBe('none');
    expect([page.veils, page.lays, page.saves]).toEqual([0, 0, 0]);
  });

  it('can wait again after it', async () => {
    const { director, fog } = make(new Page(null, null));
    director.waiting([0, 0, 0]);
    director.failed();
    await runFor(director, 1.25);
    director.waiting([1, 1, 1]);
    expect(director.phase).toBe('waiting');
    expect(fog.state).toBe('waiting');
  });
});

describe('AnswerReveal: reduced motion and slow', () => {
  it('ends in half a second in all, the camera too', async () => {
    const page = new Page(null, null);
    const { director } = make(page, { reduced: true });
    let done = false;
    director.received(ANSWER);
    void director.laid(ROUTE).then(() => {
      done = true;
    });
    expect(page.frames[0]).toBeCloseTo(0.5 / 3, 5);
    await runFor(director, 0.25, 0.0625);
    expect(done).toBe(false);
    await runFor(director, 0.3125, 0.0625);
    expect(done).toBe(true);
    expect(page.flightSeconds[0]).toBeCloseTo(0.5 / 3, 5);
  });

  it('shows the parting for 20 seconds with ?debug, which wins over reduced motion', async () => {
    const { director } = make(new Page(null, null), { slow: true, reduced: true });
    let done = false;
    director.received(ANSWER);
    void director.laid(ROUTE).then(() => {
      done = true;
    });
    await runFor(director, 20, 0.5);
    expect(done).toBe(false);
    await runFor(director, 2.5, 0.5);
    expect(done).toBe(true);
  });
});
