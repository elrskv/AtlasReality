// Shared ground for the tests of the reveal over the real journey, camera and spark. Only tests import this.

import { AnswerFog } from './answerFog';
import { AnswerReveal, type RevealOptions } from './answerReveal';
import { FakeStore } from './answerRevealFakes';
import { answered } from '../answer/askingTesting';
import type { Journey } from '../journey/journey';
import { arrival, Bench } from '../journey/journeyTesting';
import { JourneyStage } from '../journey/journeyStage';
import type { AnsweredQuestion, Arrival, SkySnapshot } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { ok, type Result } from '../core/result';
import { RevealDirector } from '../answer/revealDirector';
import { RevealGate } from './revealGate';
import { flush, starInfo, stubApi } from '../core/testing';

/** The sky the answer is laid on: stars 1 to 4, the answer's constellation 7 has 1, 2, 3 in this order. */
export const laidSky = (standingAt: number | null = null): SkySnapshot => ({
  constellations: [{ questionId: 7, question: 'q', steps: [1, 2, 3] }],
  stars: [starInfo(1), starInfo(2), starInfo(3), starInfo(4)],
  standingAt,
});

/** The answer of the service for constellation 7. */
export const ANSWER_7 = answered(7, 'q', 1);

/** A step of the game: a binary fraction, so that the times add up exactly. */
export const STEP = 1 / 32;

export class RevealBench {
  readonly bench = new Bench();
  readonly journey: Journey;
  readonly stage: JourneyStage;
  readonly reveal: AnswerReveal;
  readonly director: RevealDirector;
  readonly gate = new RevealGate();
  readonly fog = new AnswerFog();

  constructor(
    readonly api: AtlasApi,
    readonly store: FakeStore = new FakeStore(),
    options: RevealOptions = {},
    adoptDry?: (answer: AnsweredQuestion) => void,
  ) {
    this.journey = this.bench.make(api);
    this.stage = new JourneyStage(this.journey, this.bench.stars);
    this.reveal = new AnswerReveal(this.stage, this.fog, this.bench.stars, store, {
      ...options,
      opened: (id) => {
        this.bench.choice.choose(id, 0);
      },
    });
    this.director = new RevealDirector({
      reveal: this.reveal,
      stage: this.stage,
      veil: this.bench.stars,
      store,
      api,
      ...(options.engine === undefined ? {} : { engine: options.engine }),
      fogPlace: () => this.bench.camera.lookingAt(),
      gate: this.gate,
      ...(adoptDry === undefined ? {} : { adoptDry }),
    });
  }

  /** Runs the game for `seconds`: the director, then the journey (camera and spark), a frame at a time. */
  async frames(seconds: number): Promise<void> {
    for (let t = 0; t < seconds - 1e-9; t += STEP) {
      this.director.advance(STEP);
      this.journey.update(STEP);
      await flush();
    }
  }

  /** The answer has come and the sky was read: both calls the asking makes, in a row. */
  arrive(sky: SkySnapshot = laidSky()): Promise<void> {
    this.director.received(ANSWER_7);
    return this.director.laid(sky, 7);
  }
}

/** A service that writes every flight; `calls` lists the stars flown to. */
export function writingApi(flown: number[], overrides: Partial<AtlasApi> = {}): AtlasApi {
  return stubApi({
    fly: (to) => {
      flown.push(to);
      return Promise.resolve(ok(arrival(to, null)));
    },
    ...overrides,
  });
}

/** A flight the service answers when the test says. */
export function slowFlights(flown: number[]): { api: AtlasApi; answer: (value: Result<Arrival>) => void } {
  let answer: (value: Result<Arrival>) => void = () => undefined;
  const api = stubApi({
    fly: (to) => {
      flown.push(to);
      return new Promise((resolve) => {
        answer = resolve;
      });
    },
  });
  return {
    api,
    answer: (value) => {
      answer(value);
    },
  };
}
