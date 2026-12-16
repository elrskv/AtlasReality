import { beforeEach, describe, expect, it } from 'vitest';
import type { Constellations } from './asking';
import { CameraRig } from './camera';
import { Journey } from './journey';
import { arrival, flush } from './journeyTesting';
import type { ConstellationInfo, SkySnapshot } from './model';
import { ok } from './result';
import { RouteChoice, type RememberedRoute, type RouteStore } from './routeChoice';
import { answerOpened, choosingAnswers, flewAlong, watchFlights } from './routeSteps';
import { labelCandidates, LabelKind } from './starLabels';
import { StarStore } from './stars';
import { starInfo, stubApi } from './testing';
import { skyOrbit } from './views';

const route = (questionId: number, steps: number[]): ConstellationInfo => ({
  questionId,
  question: `q${String(questionId)}`,
  steps,
});

/** Two routes that share the step 1-2 (A-B) and part ways at 2; star 5 is off both. */
const abc = route(1, [1, 2, 3]);
const abd = route(2, [1, 2, 4]);
const sky: SkySnapshot = {
  constellations: [abc, abd],
  stars: [1, 2, 3, 4, 5].map((id) => starInfo(id)),
  standingAt: null,
};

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

/** A page: a journey over the sky whose flights the fake service writes, and the choice it shares. */
function page(store: RouteStore, at: number | null = null) {
  const stars = new StarStore();
  const choice = new RouteChoice(store);
  let standing = at;
  const api = stubApi({
    fly: (id) => {
      const came = standing;
      standing = id;
      return Promise.resolve(ok(arrival(id, came, [])));
    },
    knowledge: (id) => Promise.resolve(ok(arrival(id, null, []).knowledge)),
  });
  const journey = new Journey(api, stars, new CameraRig(skyOrbit([])), { arrive: () => undefined }, choice);
  const stop = watchFlights(choice, journey);
  journey.enter({ ...sky, standingAt: at });
  choice.restore(sky.constellations);
  return { journey, choice, stars, stop };
}

const flyAll = async (journey: Journey, ...ids: number[]): Promise<void> => {
  for (const id of ids) {
    await journey.flyTo(id);
    await flush();
  }
};

/** The stars the labels name as the route (the star the author stands at is named as the current one). */
const namedRoute = (p: ReturnType<typeof page>): readonly number[] => {
  const at = p.journey.standingAt.value;
  if (at === null) return [];
  return labelCandidates({
    level: 'star',
    standing: at,
    standingName: null,
    cameFrom: p.journey.cameFrom.value,
    hinted: null,
    constellations: p.journey.constellations.value,
    choice: p.choice,
    ways: [],
    stars: p.stars,
  })
    .filter(({ kind }) => kind === LabelKind.Route)
    .map(({ id }) => id);
};

let stops: (() => void)[] = [];
beforeEach(() => {
  for (const stop of stops) stop();
  stops = [];
});
const open = (store: RouteStore, at: number | null = null): ReturnType<typeof page> => {
  const made = page(store, at);
  stops.push(made.stop);
  return made;
};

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
    choosingAnswers(choice, port).layRoute(sky, 2);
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
    p.choice.choose(2, 0);
    await flyAll(p.journey, 2, 5, 2);
    expect(p.choice.current).toEqual({ questionId: 2, step: 1 });
    expect(p.journey.nextStep.value).toBe(4);
    expect(namedRoute(p)).toEqual([1, 4]);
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
    before.choice.choose(2, 0);
    await flyAll(before.journey, 2, 5);
    expect(before.journey.nextStep.value).toBeNull();
    // The reload: a new page over the same record, the sky read again, the author at the star he flew to.
    const after = open(store, 5);
    await flyAll(after.journey, 2);
    expect(after.choice.current).toEqual({ questionId: 2, step: 1 });
    expect(after.journey.nextStep.value).toBe(4);
    expect(namedRoute(after)).toEqual([1, 4]);
  });

  it('a reload on the shared star itself keeps the remembered route', () => {
    const store = memoryStore();
    store.kept = { questionId: 2, step: 1 };
    const after = open(store, 2);
    expect(after.journey.nextStep.value).toBe(4);
    expect(namedRoute(after)).toEqual([1, 4]);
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
