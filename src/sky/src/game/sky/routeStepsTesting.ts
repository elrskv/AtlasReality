// Shared ground for the tests of the route the author walks. Only tests import this module.

import { CameraRig } from '../camera/camera';
import { Journey } from '../journey/journey';
import { arrival, flush } from '../journey/journeyTesting';
import type { ConstellationInfo, KnowledgeId, SkySnapshot } from '../core/model';
import { fail, ok } from '../core/result';
import { RouteChoice, type RememberedRoute, type RouteStore } from './routeChoice';
import { watchFlights } from './routeSteps';
import { labelCandidates, LabelKind } from '../labels/starLabels';
import { StarStore } from './stars';
import { knowledgeView, starInfo, stubApi } from '../core/testing';
import { skyOrbit } from '../camera/views';

export const route = (questionId: number, steps: number[]): ConstellationInfo => ({
  questionId,
  question: `q${String(questionId)}`,
  steps,
});

/** Two routes that share the step 1-2 (A-B) and part ways at 2; star 5 is off both. */
export const abc = route(1, [1, 2, 3]);
export const abd = route(2, [1, 2, 4]);

export const skyOf = (constellations: readonly ConstellationInfo[], at: number | null): SkySnapshot => ({
  constellations,
  stars: [1, 2, 3, 4, 5].map((id) => starInfo(id)),
  standingAt: at,
});

export const memoryStore = (): RouteStore & { kept: RememberedRoute | null } => ({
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

export interface PageOptions {
  readonly constellations?: readonly ConstellationInfo[];
  /** Flights to these stars are refused by the service (404). */
  readonly refused?: readonly KnowledgeId[];
  /** A flight to the key lands on the value: the service names the knowledge otherwise. */
  readonly renamed?: ReadonlyMap<KnowledgeId, KnowledgeId>;
}

export interface Page {
  readonly journey: Journey;
  readonly choice: RouteChoice;
  readonly stars: StarStore;
  readonly stop: () => void;
}

/** A page: a journey over the sky whose trail the fake service keeps, and the choice it shares. */
export function page(store: RouteStore, at: number | null = null, options: PageOptions = {}): Page {
  const stars = new StarStore();
  const choice = new RouteChoice(store);
  const constellations = options.constellations ?? [abc, abd];
  const trail: KnowledgeId[] = at === null ? [] : [at];
  const api = stubApi({
    fly: (id) => {
      if (options.refused?.includes(id) === true) {
        return Promise.resolve(fail('service', 'refused', 'not-found', 404));
      }
      const landed = options.renamed?.get(id) ?? id;
      trail.push(landed);
      return Promise.resolve(ok(arrival(landed, trail.at(-2) ?? null, [])));
    },
    back: () => {
      if (trail.length < 2) return Promise.resolve(fail('service', 'nothing', 'nothing-behind', 409));
      trail.pop();
      return Promise.resolve(ok(arrival(trail.at(-1) ?? 0, trail.at(-2) ?? null, [])));
    },
    knowledge: (id) => Promise.resolve(ok(knowledgeView(id))),
    trail: () => Promise.resolve(ok({ standingAt: trail.at(-1) ?? null, cameFrom: trail.at(-2) ?? null })),
  });
  const journey = new Journey(api, stars, new CameraRig(skyOrbit([])), { arrive: () => undefined }, choice);
  const stop = watchFlights(choice, journey);
  const snapshot = skyOf(constellations, at);
  journey.enter(snapshot);
  choice.restore(snapshot.constellations);
  return { journey, choice, stars, stop };
}

export const flyAll = async (journey: Journey, ...ids: number[]): Promise<void> => {
  for (const id of ids) {
    await journey.flyTo(id);
    await flush();
  }
};

/** The stars the labels name as the route (the star the author stands at is named as the current one). */
export const namedRoute = (p: Page): readonly number[] => {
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

const stops: (() => void)[] = [];

/** Stop every page opened by `open`; call it from `afterEach`. */
export const stopPages = (): void => {
  for (const stop of stops.splice(0)) stop();
};

export const open = (store: RouteStore, at: number | null = null, options: PageOptions = {}): Page => {
  const made = page(store, at, options);
  stops.push(made.stop);
  return made;
};
