import { describe, expect, it } from 'vitest';
import { ANSWER, ROUTE, arrive, flush, only, routeOf, run, setup, track } from './answerRevealFakes';
import type { FakeStage } from './answerRevealFakes';

describe('AnswerReveal: the normal flow', () => {
  it('waits, gathers, parts star by star, approaches and is done', async () => {
    const { stage, fog, veil, store, director } = setup();
    director.waiting([5, 5, 5]);
    expect(director.phase).toBe('waiting');
    expect(fog.state).toBe('waiting');

    director.received(ANSWER);
    expect(store.record).toEqual({ questionId: 7, revealed: false });
    expect(director.phase).toBe('waiting');
    const done = track(director.laid(ROUTE));
    expect(store.record).toEqual({ questionId: 7, revealed: false, laid: true });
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
    const done = track(arrive(director, ANSWER, ROUTE));
    await run(director, 4);
    expect(done.done).toBe(true);
    expect(only(stage.flights).id).toBe(10);
  });

  it('keeps the whole answer in the record of a dry page', async () => {
    const { store, director } = setup({ keepAnswer: true });
    director.received(ANSWER);
    expect(store.record).toEqual({ questionId: 7, revealed: false, answer: ANSWER });
    void director.laid(ROUTE);
    expect(store.record).toEqual({ questionId: 7, revealed: false, laid: true, answer: ANSWER });
    await run(director, 4);
    expect(store.record).toEqual({ questionId: 7, revealed: true, answer: ANSWER });
  });

  it('lays the route and the emergence once, however long it runs', async () => {
    const { stage, veil, director } = setup();
    void arrive(director, ANSWER, ROUTE);
    await run(director, 4);
    expect(stage.lays).toBe(1);
    expect(veil.veils).toBe(1);
  });

  it('is done when the camera has come, not when the service has answered', async () => {
    const { stage, store, director } = setup();
    stage.autoLand = false;
    const done = track(arrive(director, ANSWER, ROUTE));
    await run(director, 4);
    expect(director.phase).toBe('approach');
    expect(done.done).toBe(false);
    only(stage.flights).land();
    await flush();
    await run(director, 0.25);
    expect(done.done).toBe(true);
    expect(store.record?.revealed).toBe(true);
  });

  it('is not undone by a refusal or an unconfirmed flight, before or after the arrival', async () => {
    for (const word of ['refused', 'unconfirmed'] as const) {
      for (const early of [true, false]) {
        const { stage, store, director } = setup();
        stage.autoLand = !early;
        const done = track(arrive(director, ANSWER, ROUTE));
        await run(director, 3);
        const flight = only(stage.flights);
        flight.answer(word);
        if (early) flight.land();
        await run(director, 1);
        expect(director.phase).toBe('done');
        expect(done.done).toBe(true);
        expect(store.record?.revealed).toBe(true);
      }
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
    void arrive(director, ANSWER, ROUTE);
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

  it('asks the veiled list when the gather starts, not when the answer is laid', async () => {
    const { stage, director } = setup();
    const route = routeOf([10, 11, 12]);
    stage.flying = true;
    void arrive(director, ANSWER, route);
    await run(director, 1);
    expect(route.asked).toBe(0);
    stage.flying = false;
    director.advance(0.25);
    expect(route.asked).toBe(1);
  });
});

describe('AnswerReveal: skip', () => {
  it('jumps from the gather and from the parting to the approach and ends the fog', async () => {
    for (const before of [0.5, 2]) {
      const { stage, fog, veil, director } = setup();
      void arrive(director, ANSWER, ROUTE);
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
    void arrive(director, ANSWER, ROUTE);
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
    void arrive(director, ANSWER, ROUTE);
    director.skip();
    await run(director, 0.5);
    expect(director.phase).toBe('approach');
    await run(director, 0.75);
    expect(director.phase).toBe('done');
  });

  it('with the flight not landed, the approach waits for it and then ends', async () => {
    const { stage, director } = setup();
    stage.autoLand = false;
    const done = track(arrive(director, ANSWER, ROUTE));
    await run(director, 0.5);
    director.skip();
    await run(director, 1.5);
    expect(director.phase).toBe('approach');
    only(stage.flights).land();
    await flush();
    await run(director, 0.25);
    expect(director.phase).toBe('done');
    expect(done.done).toBe(true);
  });
});

describe('AnswerReveal: the star where the traveller stands', () => {
  it('makes no flight, only the camera, and does not veil that star', async () => {
    const { stage, veil, director } = setup();
    stage.standingAt = 10;
    const done = track(arrive(director, ANSWER, ROUTE));
    await run(director, 4);
    expect(done.done).toBe(true);
    expect(stage.flights).toHaveLength(0);
    expect(stage.looks).toEqual([10]);
    expect(veil.everHidden.has(10)).toBe(false);
  });

  it('never veils the current star, wherever it is in the route', async () => {
    const { stage, veil, director } = setup();
    stage.standingAt = 11;
    void arrive(director, ANSWER, ROUTE);
    await run(director, 4);
    expect([...veil.everHidden].sort()).toEqual([10, 12]);
    expect(veil.order).not.toContain(11);
  });
});
