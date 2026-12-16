import { computed } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { RouteChoice, type RememberedRoute, type RouteStore } from './routeChoice';
import { choosingAnswers } from './routeSteps';

const route = (questionId: number, steps: number[]) => ({
  questionId,
  question: `q${String(questionId)}`,
  steps,
});

describe('RouteChoice.next', () => {
  it('follows the remembered route when the star stands on it', () => {
    const routes = [route(1, [1, 2, 3]), route(2, [5, 2, 6])];
    const choice = new RouteChoice();
    choice.choose(1, 1);
    expect(choice.next(routes, 2, 5)).toBe(3);
    choice.choose(2, 1);
    expect(choice.next(routes, 2, 1)).toBe(6);
  });

  it('carrying to a new answer chooses the route of the new answer', () => {
    const routes = [route(1, [1, 2, 3]), route(2, [2, 7, 8])];
    const choice = new RouteChoice();
    choice.choose(1, 1);
    expect(choice.next(routes, 2, null)).toBe(3);
    choice.choose(2, 0);
    expect(choice.next(routes, 2, 1)).toBe(7);
  });

  it('a flight to the side does not reset it: back on the route, it goes on', () => {
    const routes = [route(1, [1, 2, 3]), route(2, [9, 2, 4])];
    const choice = new RouteChoice();
    choice.choose(1, 1);
    expect(choice.next(routes, 50, 2)).toBeNull();
    expect(choice.next(routes, 2, 50)).toBe(3);
    expect(choice.current).toEqual({ questionId: 1, step: 1 });
  });

  it('has no step at the end of the remembered route, though another route goes on', () => {
    const routes = [route(1, [1, 2]), route(2, [3, 2, 4])];
    const choice = new RouteChoice();
    choice.choose(1, 1);
    expect(choice.next(routes, 2, 3)).toBeNull();
  });

  it('takes the place nearest the remembered step when a route passes the star twice', () => {
    const routes = [route(1, [2, 5, 2, 6])];
    const choice = new RouteChoice();
    choice.choose(1, 2);
    expect(choice.next(routes, 2, 5)).toBe(6);
    choice.choose(1, 0);
    expect(choice.next(routes, 2, null)).toBe(5);
  });
});

describe('RouteChoice fallbacks', () => {
  const routes = [route(1, [1, 2, 3]), route(2, [5, 2, 6])];

  it('without a remembered route, follows the route the author came along', () => {
    const choice = new RouteChoice();
    expect(choice.next(routes, 2, 1)).toBe(3);
    expect(choice.next(routes, 2, 5)).toBe(6);
  });

  it('with a remembered route that does not hold the star, does the same', () => {
    const choice = new RouteChoice();
    choice.choose(1, 1);
    expect(choice.next([route(1, [1, 4, 3]), route(2, [5, 2, 6])], 2, 5)).toBe(6);
    choice.choose(77, 0);
    expect(choice.next(routes, 2, 1)).toBe(3);
  });

  it('came from elsewhere: the last route that goes on', () => {
    const choice = new RouteChoice();
    expect(choice.next(routes, 2, null)).toBe(6);
    expect(choice.next(routes, 2, 99)).toBe(6);
    expect(choice.next([route(1, [1, 2, 3]), route(2, [5, 2])], 2, null)).toBe(3);
  });

  it('ends with the route the author came along, even where another route goes on', () => {
    const shared = [route(1, [1, 2]), route(2, [3, 2, 4])];
    const choice = new RouteChoice();
    expect(choice.next(shared, 2, 1)).toBeNull();
    expect(choice.next(shared, 2, 3)).toBe(4);
  });

  it('has nothing at the end of a route or off routes', () => {
    const choice = new RouteChoice();
    expect(choice.next(routes, 3, 2)).toBeNull();
    expect(choice.next(routes, 42, null)).toBeNull();
    expect(choice.next([], 1, null)).toBeNull();
  });
});

describe('RouteChoice memory across a reload', () => {
  const memoryStore = (): RouteStore & { kept: RememberedRoute | null } => ({
    kept: null,
    load() {
      return this.kept;
    },
    save(value) {
      this.kept = value;
    },
    clear() {
      this.kept = null;
    },
  });

  it('saves on choose and restores into a new choice', () => {
    const store = memoryStore();
    new RouteChoice(store).choose(1, 1);
    expect(store.kept).toEqual({ questionId: 1, step: 1 });
    const after = new RouteChoice(store);
    expect(after.current).toBeNull();
    after.restore([route(1, [1, 2, 3])]);
    expect(after.current).toEqual({ questionId: 1, step: 1 });
  });

  it('after a side flight and a reload, the route goes on', () => {
    const routes = [route(1, [1, 2, 3]), route(2, [9, 2, 4])];
    const store = memoryStore();
    const before = new RouteChoice(store);
    before.choose(1, 1);
    expect(before.next(routes, 50, 2)).toBeNull();
    const after = new RouteChoice(store);
    after.restore(routes);
    expect(after.next(routes, 2, 50)).toBe(3);
  });

  it('after a reload, a shared step still follows the remembered route', () => {
    const abc = route(1, [10, 11, 12]);
    const abd = route(2, [10, 11, 13]);
    const store = memoryStore();
    new RouteChoice(store).choose(1, 1);
    const after = new RouteChoice(store);
    after.restore([abc, abd]);
    expect(after.next([abc, abd], 11, 10)).toBe(12);
  });

  it('after a reload, a route ending at a shared star has no step, though another goes on', () => {
    const routes = [route(1, [1, 2]), route(2, [3, 2, 4])];
    const store = memoryStore();
    new RouteChoice(store).choose(1, 1);
    const after = new RouteChoice(store);
    after.restore(routes);
    expect(after.next(routes, 2, 3)).toBeNull();
  });

  it('forgets a route whose question or step is gone, in the store too', () => {
    const store = memoryStore();
    store.kept = { questionId: 5, step: 0 };
    const gone = new RouteChoice(store);
    gone.restore([route(1, [1, 2])]);
    expect(gone.current).toBeNull();
    expect(store.kept).toBeNull();
    store.kept = { questionId: 1, step: 2 };
    const short = new RouteChoice(store);
    short.restore([route(1, [1, 2])]);
    expect(short.current).toBeNull();
    expect(store.kept).toBeNull();
  });

  it('on a dry page a question not on the sky is forgotten, and the trial answer laid is opened at step 0', () => {
    const store = memoryStore();
    store.kept = { questionId: 5, step: 1 };
    const dry = new RouteChoice(store);
    dry.restore([route(1, [1, 2])]);
    expect(dry.current).toBeNull();
    expect(store.kept).toBeNull();
    // The recovered trial answer is laid after the restore: it is opened like any answer.
    const sky = { constellations: [route(1, [1, 2]), route(5, [7, 8])], stars: [], standingAt: null };
    choosingAnswers(dry, { layRoute: () => undefined }).layRoute(sky, 5);
    expect(dry.current).toEqual({ questionId: 5, step: 0 });
    expect(store.kept).toEqual({ questionId: 5, step: 0 });
  });

  it('restores nothing without a store or a record', () => {
    const none = new RouteChoice();
    none.restore([route(1, [1])]);
    expect(none.current).toBeNull();
    const empty = new RouteChoice(memoryStore());
    empty.restore([route(1, [1])]);
    expect(empty.current).toBeNull();
  });
});

describe('RouteChoice.route: the route the labels name', () => {
  const abc = route(1, [10, 11, 12]);
  const abd = route(2, [10, 11, 13]);

  it('is the route whose step `next` gives, at every place of the rules', () => {
    const shared = [abc, abd];
    const held = new RouteChoice();
    held.choose(1, 1);
    expect(held.route(shared, 11, 10)?.questionId).toBe(1);
    expect(new RouteChoice().route(shared, 11, 10)?.questionId).toBe(2);
    expect(new RouteChoice().route(shared, 11, null)?.questionId).toBe(2);
  });

  it('names the route the author came along even where it ends, else the last that holds the star', () => {
    const ends = [route(1, [1, 2]), route(2, [3, 2, 4])];
    expect(new RouteChoice().route(ends, 2, 1)?.questionId).toBe(1);
    expect(new RouteChoice().route([route(1, [2, 1]), route(2, [3, 1])], 1, null)?.questionId).toBe(2);
    expect(new RouteChoice().route(ends, 99, null)).toBeNull();
  });

  it('changes with the choice, so what is computed from it follows', () => {
    const choice = new RouteChoice();
    const seen = computed(() => choice.route([abc, abd], 11, 10)?.questionId);
    expect(seen.value).toBe(2);
    choice.choose(1, 1);
    expect(seen.value).toBe(1);
  });
});

describe('RouteChoice shared step A-B (TD-43)', () => {
  const abc = route(1, [10, 11, 12]);
  const abd = route(2, [10, 11, 13]);

  it('of the routes the author came along that go on, takes the last given', () => {
    expect(new RouteChoice().next([abc, abd], 11, 10)).toBe(13);
    expect(new RouteChoice().next([abd, abc], 11, 10)).toBe(12);
  });

  it('skips a route that ends here', () => {
    const ab = route(3, [10, 11]);
    expect(new RouteChoice().next([abc, ab], 11, 10)).toBe(12);
    expect(new RouteChoice().next([ab], 11, 10)).toBeNull();
  });

  it('the remembered route decides over the last given', () => {
    const choice = new RouteChoice();
    choice.choose(1, 1);
    expect(choice.next([abc, abd], 11, 10)).toBe(12);
  });
});
