import { afterEach, describe, expect, it } from 'vitest';
import type { Constellations } from './asking';
import { RouteChoice } from './routeChoice';
import { answerOpened, choosingAnswers, flewAlong } from './routeSteps';
import {
  abc,
  abd,
  flyAll,
  memoryStore,
  namedRoute,
  open,
  route,
  skyOf,
  stopPages,
} from './routeStepsTesting';

afterEach(stopPages);

describe('flewAlong', () => {
  it('chooses the step arrived at; a flight that is no step changes nothing', () => {
    const choice = new RouteChoice();
    flewAlong(choice, [abc], 1, 2);
    expect(choice.current).toEqual({ questionId: 1, step: 1 });
    flewAlong(choice, [abc], 2, 1);
    flewAlong(choice, [abc], 1, 3);
    flewAlong(choice, [abc], 3, 99);
    expect(choice.current).toEqual({ questionId: 1, step: 1 });
  });

  it('keeps the remembered route over the last given where both hold the step', () => {
    const choice = new RouteChoice();
    choice.choose(1, 0);
    flewAlong(choice, [abc, abd], 1, 2);
    expect(choice.current).toEqual({ questionId: 1, step: 1 });
    const fresh = new RouteChoice();
    flewAlong(fresh, [abc, abd], 1, 2);
    expect(fresh.current).toEqual({ questionId: 2, step: 1 });
  });

  it('with nothing remembered, takes the last given of the routes that go on, not one that ends here', () => {
    const long = route(1, [1, 2, 3]);
    const short = route(2, [1, 2]);
    const choice = new RouteChoice();
    flewAlong(choice, [long, short], 1, 2);
    expect(choice.current).toEqual({ questionId: 1, step: 1 });
    const none = new RouteChoice();
    flewAlong(none, [short], 1, 2);
    expect(none.current).toEqual({ questionId: 2, step: 1 });
  });

  it('when the remembered route lacks the step, takes the route that goes on, not the last given', () => {
    const choice = new RouteChoice();
    choice.choose(7, 0);
    flewAlong(choice, [route(1, [1, 2, 3]), route(2, [1, 2])], 1, 2);
    expect(choice.current).toEqual({ questionId: 1, step: 1 });
  });

  it('flying along a step of another route chooses that route, though the remembered one holds the star', () => {
    const choice = new RouteChoice();
    choice.choose(1, 1);
    flewAlong(choice, [route(1, [5, 2, 3]), route(2, [1, 2, 4])], 1, 2);
    expect(choice.current).toEqual({ questionId: 2, step: 1 });
  });

  it('takes the place nearest the remembered step where the route repeats the step', () => {
    const loop = route(1, [1, 2, 7, 1, 2, 8]);
    const choice = new RouteChoice();
    choice.choose(1, 4);
    flewAlong(choice, [loop], 1, 2);
    expect(choice.current).toEqual({ questionId: 1, step: 4 });
    choice.choose(1, 0);
    flewAlong(choice, [loop], 1, 2);
    expect(choice.current).toEqual({ questionId: 1, step: 1 });
  });
});

describe('answerOpened and choosingAnswers', () => {
  it('opening an answer chooses its route at step 0, after the sky has laid it', () => {
    const choice = new RouteChoice();
    const laid: number[] = [];
    const port: Constellations = {
      layRoute: (_sky, questionId) => {
        laid.push(questionId);
      },
    };
    choosingAnswers(choice, port).layRoute(skyOf([abc, abd], null), 2);
    expect(laid).toEqual([2]);
    expect(choice.current).toEqual({ questionId: 2, step: 0 });
    answerOpened(choice, 1);
    expect(choice.current).toEqual({ questionId: 1, step: 0 });
  });
});

describe('the route the author walks, in the journey (BUG-018)', () => {
  it('a flight along a step chooses the route, and the button follows it', async () => {
    const p = open(memoryStore(), 1);
    expect(p.choice.current).toBeNull();
    await flyAll(p.journey, 2);
    expect(p.choice.current).toEqual({ questionId: 2, step: 1 });
    expect(p.journey.nextStep.value).toBe(4);
  });

  it('a side flight and back keeps the remembered route; button and labels agree', async () => {
    const p = open(memoryStore(), 1);
    p.choice.choose(1, 0);
    await flyAll(p.journey, 2, 5, 2);
    expect(p.choice.current).toEqual({ questionId: 1, step: 1 });
    expect(p.journey.nextStep.value).toBe(3);
    expect(namedRoute(p)).toEqual([1, 3]);
  });

  it('the shared step A-B follows the route chosen, either one', async () => {
    const first = open(memoryStore(), 1);
    first.choice.choose(1, 0);
    await flyAll(first.journey, 2);
    expect(first.journey.nextStep.value).toBe(3);
    expect(namedRoute(first)).toEqual([1, 3]);
    const second = open(memoryStore(), 1);
    second.choice.choose(2, 0);
    await flyAll(second.journey, 2);
    expect(second.journey.nextStep.value).toBe(4);
    expect(namedRoute(second)).toEqual([1, 4]);
  });

  it('a reload after a side flight still goes on along the route, in the button and the labels', async () => {
    const store = memoryStore();
    const before = open(store, 1);
    before.choice.choose(1, 0);
    await flyAll(before.journey, 2, 5);
    expect(before.journey.nextStep.value).toBeNull();
    // The reload: a new page over the same record, the sky read again, the author at the star he flew to.
    const after = open(store, 5);
    expect(after.choice.current).toEqual({ questionId: 1, step: 1 });
    await flyAll(after.journey, 2);
    expect(after.choice.current).toEqual({ questionId: 1, step: 1 });
    expect(after.journey.nextStep.value).toBe(3);
    expect(namedRoute(after)).toEqual([1, 3]);
  });

  it('a reload on the shared star itself keeps the remembered route', () => {
    const store = memoryStore();
    store.kept = { questionId: 1, step: 1 };
    const after = open(store, 2);
    expect(after.choice.current).toEqual({ questionId: 1, step: 1 });
    expect(after.journey.nextStep.value).toBe(3);
    expect(namedRoute(after)).toEqual([1, 3]);
  });

  it('the button and the labels share one choice: choosing changes both at once', () => {
    const p = open(memoryStore(), 2);
    p.choice.choose(1, 1);
    expect(p.journey.nextStep.value).toBe(3);
    expect(namedRoute(p)).toEqual([1, 3]);
    p.choice.choose(2, 1);
    expect(p.journey.nextStep.value).toBe(4);
    expect(namedRoute(p)).toEqual([1, 4]);
  });
});
