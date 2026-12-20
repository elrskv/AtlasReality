import { describe, expect, it } from 'vitest';
import { LANDING_MARGIN_SECONDS } from './answerReveal';
import {
  ANSWER,
  ROUTE,
  answerOf,
  arrive,
  flush,
  only,
  routeOf,
  run,
  setup,
  track,
} from './answerRevealFakes';

describe('AnswerReveal: a flight that never lands', () => {
  it('ends by its time limit, a margin after the approach time', async () => {
    const { stage, store, director } = setup();
    stage.autoLand = false;
    const done = track(arrive(director, ANSWER, ROUTE));
    await run(director, 3.5 + LANDING_MARGIN_SECONDS - 0.25);
    expect(director.phase).toBe('approach');
    expect(done.done).toBe(false);
    await run(director, 0.5);
    expect(director.phase).toBe('done');
    expect(done.done).toBe(true);
    expect(store.record?.revealed).toBe(true);
  });

  it('is not marked landed by the late landing of a flight of the run before', async () => {
    const { stage, director } = setup();
    stage.autoLand = false;
    void arrive(director, ANSWER, ROUTE);
    await run(director, 3.5 + LANDING_MARGIN_SECONDS);
    expect(director.phase).toBe('done');
    const second = track(arrive(director, answerOf(8), routeOf([20, 21])));
    await run(director, 3);
    only(stage.flights.slice(0, 1)).land();
    await flush();
    await run(director, 0.5);
    expect(director.phase).toBe('approach');
    expect(second.done).toBe(false);
    await run(director, LANDING_MARGIN_SECONDS);
    expect(second.done).toBe(true);
  });
});

describe('AnswerReveal: one very large advance', () => {
  it('runs through gather, parting and approach at once and is done', async () => {
    const { stage, veil, fog, store, director } = setup();
    stage.autoLand = false;
    const done = track(arrive(director, ANSWER, ROUTE));
    director.advance(100);
    await flush();
    expect(director.phase).toBe('done');
    expect(done.done).toBe(true);
    expect(veil.hidden.size).toBe(0);
    expect(fog.state).toBe('done');
    expect(store.record).toEqual({ questionId: 7, revealed: true });
  });
});

describe('AnswerReveal: the record comes before the sky', () => {
  it('keeps the received record when no route is laid, and when the old reveal ends meanwhile', async () => {
    const { store, director } = setup();
    void arrive(director, ANSWER, ROUTE);
    director.received(answerOf(8));
    expect(store.record).toEqual({ questionId: 8, revealed: false });
    await run(director, 4);
    expect(director.phase).toBe('done');
    expect(store.record).toEqual({ questionId: 8, revealed: false });
  });

  it('has nothing to start when laid comes with no answer received', async () => {
    const { store, director } = setup();
    const done = track(director.laid(ROUTE));
    await flush();
    expect(done.done).toBe(true);
    expect(director.phase).toBe('idle');
    expect(store.saved).toHaveLength(0);
  });
});

describe('AnswerReveal: a second answer', () => {
  it('replaces the answer held for a flight, and settles the held one', async () => {
    const { stage, store, director } = setup();
    stage.flying = true;
    const first = track(arrive(director, answerOf(7), routeOf([10, 11, 12])));
    const second = track(arrive(director, answerOf(8), routeOf([20, 21])));
    await flush();
    expect(first.done).toBe(true);
    expect(second.done).toBe(false);
    expect(director.phase).toBe('held');
    stage.flying = false;
    await run(director, 4);
    expect(second.done).toBe(true);
    expect(stage.laidFor).toEqual([8]);
    expect(only(stage.flights).id).toBe(20);
    expect(store.record).toEqual({ questionId: 8, revealed: true });
  });

  it('waits its turn in the gather, the parting and the approach, and then runs', async () => {
    for (const before of [0.5, 2, 3]) {
      const { stage, store, director } = setup();
      const first = track(arrive(director, answerOf(7), routeOf([10, 11, 12])));
      await run(director, before);
      const second = track(arrive(director, answerOf(8), routeOf([20, 21])));
      expect(second.done).toBe(false);
      expect(store.record).toEqual({ questionId: 8, revealed: false, laid: true });
      await run(director, 3.5 - before);
      expect(first.done).toBe(true);
      expect(store.record).toEqual({ questionId: 8, revealed: false, laid: true });
      await run(director, 3.25);
      expect(second.done).toBe(true);
      expect(stage.flights.map((flight) => flight.id)).toEqual([10, 20]);
      expect(stage.laidFor).toEqual([7, 8]);
      expect(store.record).toEqual({ questionId: 8, revealed: true });
    }
  });

  it('keeps only the last of several queued answers', async () => {
    const { stage, director } = setup();
    void arrive(director, answerOf(7), routeOf([10, 11, 12]));
    await run(director, 0.5);
    const middle = track(arrive(director, answerOf(8), routeOf([20])));
    const last = track(arrive(director, answerOf(9), routeOf([30])));
    await flush();
    expect(middle.done).toBe(true);
    await run(director, 8);
    expect(last.done).toBe(true);
    expect(stage.laidFor).toEqual([7, 9]);
  });

  it('can be followed by a second run on the same director', async () => {
    const { stage, veil, director } = setup();
    void arrive(director, ANSWER, ROUTE);
    await run(director, 4);
    expect(director.phase).toBe('done');
    director.waiting([1, 1, 1]);
    expect(director.phase).toBe('waiting');
    const done = track(arrive(director, answerOf(8), routeOf([20, 21])));
    await run(director, 4);
    expect(done.done).toBe(true);
    expect(stage.flights.map((flight) => flight.id)).toEqual([10, 20]);
    expect(veil.veils).toBe(2);
  });
});

describe('AnswerReveal: a new question while an answer is held', () => {
  it('stands the new fog and holds the old answer until the new one comes', async () => {
    const { stage, fog, director } = setup();
    stage.flying = true;
    void arrive(director, answerOf(7), routeOf([10, 11, 12]));
    director.waiting([1, 1, 1]);
    expect(director.phase).toBe('held');
    expect(fog.state).toBe('waiting');
    stage.flying = false;
    await run(director, 2);
    expect(director.phase).toBe('held');
    expect(stage.lays).toBe(0);
    void arrive(director, answerOf(8), routeOf([20, 21]));
    expect(director.phase).toBe('gather');
    expect(stage.laidFor).toEqual([8]);
  });

  it('goes on with the held answer when the new question fails', async () => {
    const { stage, fog, director } = setup();
    stage.flying = true;
    const held = track(arrive(director, answerOf(7), routeOf([10, 11, 12])));
    director.waiting([1, 1, 1]);
    director.failed();
    stage.flying = false;
    await run(director, 4);
    expect(held.done).toBe(true);
    expect(stage.laidFor).toEqual([7]);
    expect(fog.state).toBe('done');
  });
});

describe('AnswerReveal: a route with no places', () => {
  it('disperses the fog that waited, so that it does not stay', async () => {
    const { stage, fog, director } = setup();
    stage.places = [];
    director.waiting([0, 0, 0]);
    await run(director, 1);
    expect(fog.shown).toBe(true);
    void arrive(director, ANSWER, ROUTE);
    await run(director, 1.25);
    expect(fog.shown).toBe(false);
    expect(fog.state).toBe('none');
  });
});
