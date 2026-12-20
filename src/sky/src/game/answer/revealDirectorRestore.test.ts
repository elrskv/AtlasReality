import { describe, expect, it } from 'vitest';
import { FakeEngine, FakeStore } from '../reveal/answerRevealFakes';
import type { AnsweredQuestion } from '../core/model';
import { fail, ok, type Result } from '../core/result';
import { ANSWER_7, laidSky, RevealBench, writingApi } from '../reveal/revealTesting';

const unfinished = (): FakeStore => {
  const store = new FakeStore();
  store.record = { questionId: 7, revealed: false, laid: true };
  return store;
};

describe('the director after a reload', () => {
  it('keeps the answer and the reveal when the service cannot give the answer now (3b)', async () => {
    let up = false;
    const api = {
      ...writingApi([]),
      question: (): Promise<Result<AnsweredQuestion>> =>
        Promise.resolve(up ? ok(ANSWER_7) : fail('offline', 'нет связи')),
    };
    const b = new RevealBench(api, unfinished());
    const sky = laidSky();
    const back = await b.director.restore(sky);
    expect(back).toEqual({ answer: null, unfinished: true });
    expect(b.bench.stars.isVeiled(2)).toBe(true);
    expect(b.store.record?.revealed).toBe(false);
    expect(await b.director.reread()).toBeNull();
    up = true;
    expect(await b.director.reread()).toEqual(ANSWER_7);
  });

  it('lets the veiled stars and the held threads go when the restored answer is not shown (3a)', async () => {
    const engine = new FakeEngine();
    const b = new RevealBench(
      { ...writingApi([]), question: () => Promise.resolve(ok(ANSWER_7)) },
      unfinished(),
      {
        engine,
      },
    );
    await b.director.restore(laidSky());
    b.journey.enter(laidSky());
    expect(b.bench.stars.isVeiled(2)).toBe(true);
    b.director.forget();
    expect(b.bench.stars.isVeiled(2)).toBe(false);
    expect(b.bench.stars.isVeiled(3)).toBe(false);
    expect(engine.finishes).toBe(1);
  });

  it('holds the fresh threads of the route out of sight from the first frame (5)', async () => {
    const engine = new FakeEngine();
    const b = new RevealBench(
      { ...writingApi([]), question: () => Promise.resolve(ok(ANSWER_7)) },
      unfinished(),
      {
        engine,
      },
    );
    await b.director.restore(laidSky());
    expect(engine.held).toEqual([
      [
        [1, 2],
        [2, 3],
      ],
    ]);
  });

  it('holds nothing for an answer that was shown to the end', async () => {
    const engine = new FakeEngine();
    const store = new FakeStore();
    store.record = { questionId: 7, revealed: true };
    const b = new RevealBench({ ...writingApi([]), question: () => Promise.resolve(ok(ANSWER_7)) }, store, {
      engine,
    });
    await b.director.restore(laidSky());
    expect(engine.held).toEqual([]);
  });
});
