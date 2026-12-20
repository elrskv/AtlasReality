import { describe, expect, it } from 'vitest';
import { AnswerFog } from './answerFog';
import { AnswerReveal } from './answerReveal';
import {
  ANSWER,
  FakeEngine,
  FakeStage,
  FakeStore,
  FakeVeil,
  arrive,
  only,
  routeOf,
  run,
  setup,
} from './answerRevealFakes';

describe('AnswerReveal: the engine side', () => {
  it('is told when the fog is shown and when it is gone, not every frame', async () => {
    const engine = new FakeEngine();
    const { director } = setup({ engine });
    director.waiting([0, 0, 0]);
    expect(engine.shown).toEqual([]);
    await run(director, 0.5);
    expect(engine.shown).toEqual([true]);
    void arrive(director, ANSWER, routeOf([10, 11, 12]));
    await run(director, 5);
    expect(director.phase).toBe('done');
    expect(engine.shown).toEqual([true, false]);
  });

  it('hides the fog that was dispersed when no answer came', async () => {
    const engine = new FakeEngine();
    const { director } = setup({ engine });
    director.waiting([0, 0, 0]);
    await run(director, 1);
    director.failed();
    await run(director, 1.25);
    expect(engine.shown).toEqual([true, false]);
  });

  it('sets the moments of the stars and threads once, when the gather starts, in seconds from then', async () => {
    const engine = new FakeEngine();
    const { director } = setup({ engine });
    const route = { ...routeOf([10, 11, 12]), fresh: [[10, 11]] as const };
    void arrive(director, ANSWER, route);
    const emergence = only(engine.emerged);
    expect(emergence.stars).toEqual([
      { id: 10, at: 1 },
      { id: 11, at: 1.5 },
      { id: 12, at: 2 },
    ]);
    expect(emergence.edges).toEqual([{ from: 10, to: 11, at: 1.5 }]);
    await run(director, 5);
    expect(engine.emerged).toHaveLength(1);
  });

  it('sets the moments of a route held for a flight when the gather starts, not when it was laid', async () => {
    const engine = new FakeEngine();
    const { stage, director } = setup({ engine });
    stage.flying = true;
    void arrive(director, ANSWER, routeOf([10, 11]));
    expect(engine.emerged).toHaveLength(0);
    stage.flying = false;
    await run(director, 0.25);
    expect(only(engine.emerged).stars[0]?.at).toBe(1);
  });

  it('lifts the veil once at the gather and only settles the stars as the fog passes them (plan item 10)', async () => {
    const engine = new FakeEngine();
    const { director, veil } = setup({ engine });
    void arrive(director, ANSWER, routeOf([10, 11, 12]));
    expect(veil.lifts).toEqual([{ ids: [10, 11, 12], conceal: true }]);
    expect(veil.order).toEqual([]);
    await run(director, 5);
    expect(veil.lifts).toHaveLength(1);
    expect(veil.settled).toEqual([10, 11, 12]);
  });

  it('with reduced motion sends no moments and lifts the stars whole', () => {
    const engine = new FakeEngine();
    const { director, veil } = setup({ engine, reduced: true });
    void arrive(director, ANSWER, routeOf([10, 11]));
    expect(engine.emerged).toHaveLength(0);
    expect(engine.finishes).toBe(1);
    expect(veil.lifts).toEqual([{ ids: [10, 11], conceal: false }]);
  });

  it('with reduced motion and the slow debug time keeps the moments', () => {
    const engine = new FakeEngine();
    const { director } = setup({ engine, reduced: true, slow: true });
    void arrive(director, ANSWER, routeOf([10, 11]));
    expect(engine.emerged).toHaveLength(1);
  });

  it('tells the engine to bring everything out at once when the reveal is skipped', async () => {
    const engine = new FakeEngine();
    const { director } = setup({ engine });
    void arrive(director, ANSWER, routeOf([10, 11, 12]));
    await run(director, 0.5);
    expect(director.skip()).toBe(true);
    expect(engine.finishes).toBe(1);
  });

  it('does not ask the engine to finish when there is nothing to skip', () => {
    const engine = new FakeEngine();
    const { director } = setup({ engine });
    expect(director.skip()).toBe(false);
    expect(engine.finishes).toBe(0);
  });
});

describe('AnswerReveal: the number of the constellation and the route chosen', () => {
  it('lays and frames the constellation under its own number when the route has one (a dry run)', async () => {
    const { stage, director } = setup();
    void arrive(director, ANSWER, { ...routeOf([10, 11]), questionId: 2 ** 40 });
    await run(director, 5);
    expect(stage.laidFor).toEqual([2 ** 40]);
    expect(stage.framed).toEqual([2 ** 40]);
  });

  it('chooses the route at its first star when the transfer begins, with the number of the constellation', async () => {
    const opened: number[] = [];
    const { stage, director } = setup({ opened: (id) => opened.push(id) });
    void arrive(director, ANSWER, { ...routeOf([10, 11]), questionId: 99 });
    await run(director, 1.25);
    expect(opened).toEqual([]);
    await run(director, 4);
    expect(opened).toEqual([99]);
    expect(only(stage.flights).id).toBe(10);
  });

  it('chooses it also when the author already stands at the first star (no flight, the camera comes)', async () => {
    const opened: number[] = [];
    const { stage, director } = setup({ opened: (id) => opened.push(id) });
    stage.standingAt = 10;
    void arrive(director, ANSWER, routeOf([10, 11]));
    await run(director, 5);
    expect(opened).toEqual([ANSWER.id]);
    expect(stage.flights).toHaveLength(0);
    expect(stage.looks).toEqual([10]);
  });
});

describe('AnswerReveal: the phase as a signal', () => {
  it('moves with every phase, so that the input gate can follow it', () => {
    const { director } = setup();
    const seen = [director.phases.value];
    director.waiting([0, 0, 0]);
    seen.push(director.phases.value);
    void arrive(director, ANSWER, routeOf([10, 11]));
    for (let i = 0; i < 24; i++) {
      director.advance(0.25);
      if (seen.at(-1) !== director.phases.value) seen.push(director.phases.value);
    }
    expect(seen).toEqual(['idle', 'waiting', 'gather', 'parting', 'approach', 'done']);
  });

  it('is built from its own parts without the engine or the hook', () => {
    const director = new AnswerReveal(new FakeStage(), new AnswerFog(), new FakeVeil(), new FakeStore());
    expect(director.phase).toBe('idle');
  });
});
