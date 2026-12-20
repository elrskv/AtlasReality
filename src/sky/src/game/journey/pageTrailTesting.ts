// Shared ground for the tests of the trail over stars the service does not know (BUG-017). Only tests
// import this module. The fake service keeps its trail as B001 does: a flight adds the star unless the
// service stands there already, an old number merged into another knowledge is written (and read) as that
// one, and «Назад» takes the last star off, refusing with 409 when one star or none is left.

import { answered } from '../answer/askingTesting';
import type { Journey } from './journey';
import { Bench, land } from './journeyTesting';
import type { AnsweredQuestion, Arrival, KnowledgeId, SkySnapshot, Trail } from '../core/model';
import { withPageStars, type PageApi } from './pageStars';
import { fail, ok, type Result } from '../core/result';
import type { StarStore } from '../sky/stars';
import { knowledgeView, starInfo, stubApi } from '../core/testing';

/** P (77) and Q (78) were made by a dry answer and rolled back with it. */
export const PAGE = [77, 78];
export const X = 1;
export const A = 2;
export const B = 3;
export const C = 4;
export const P = 77;
export const Q = 78;
/** An old number of A, merged into it. */
export const OLD_A = 9;

export const dry: AnsweredQuestion = {
  ...answered(900, 'q', 1_000),
  route: [
    { knowledge: P, name: 'P', why: '' },
    { knowledge: 78, name: 'Q', why: '' },
  ],
};

const theSky: SkySnapshot = {
  constellations: [{ questionId: 1, question: 'q', steps: [X, A, B, C] }],
  // X burns: the author has been there.
  stars: [starInfo(X, 0, true), ...[A, B, C, OLD_A, ...PAGE].map((id) => starInfo(id))],
  standingAt: null,
};

/**
 * How the next write goes wrong: `lose` — done, its answer lost; `fail500` — done, then the service fails
 * reading the knowledge (B001 saves the trail first); `drop` — never reaches the service.
 */
export type Fault = 'lose' | 'fail500' | 'drop';

export class FakeService {
  readonly trail: KnowledgeId[] = [];
  backs = 0;
  next: Fault | null = null;
  /** The trail cannot be read. */
  trailDown = false;
  /** Knowledge cannot be read. */
  knowledgeDown = false;
  /** The next reading of the trail is taken now and answered only when `release` is called. */
  slowTrail = false;
  release: () => void = () => undefined;

  private readTrail(): Promise<Result<Trail>> {
    if (this.trailDown) return Promise.resolve(fail<never>('offline', 'no connection'));
    const now = ok({ standingAt: this.trail.at(-1) ?? null, cameFrom: this.trail.at(-2) ?? null });
    if (!this.slowTrail) return Promise.resolve(now);
    this.slowTrail = false;
    return new Promise((resolve) => {
      this.release = () => {
        resolve(now);
      };
    });
  }

  private answer(): Promise<Result<Arrival>> {
    const at = this.trail.at(-1) ?? 0;
    const fault = this.next;
    this.next = null;
    if (fault === 'lose') return Promise.resolve(fail('offline', 'no connection'));
    if (fault === 'fail500') return Promise.resolve(fail('service', 'failure', 'internal', 500));
    return Promise.resolve(
      ok({
        trail: { standingAt: at, cameFrom: this.trail.at(-2) ?? null },
        knowledge: knowledgeView(at),
        firstVisit: false,
      }),
    );
  }

  private dropped(): boolean {
    if (this.next !== 'drop') return false;
    this.next = null;
    return true;
  }

  readonly api: PageApi = withPageStars(
    stubApi({
      sky: () => Promise.resolve(ok(theSky)),
      ask: () => Promise.resolve(ok(dry)),
      fly: (asked) => {
        if (PAGE.includes(asked)) return Promise.resolve(fail('service', 'no', 'not-found', 404));
        if (this.dropped()) return Promise.resolve(fail('offline', 'no connection'));
        const to = asked === OLD_A ? A : asked;
        if (this.trail.at(-1) !== to) this.trail.push(to);
        return this.answer();
      },
      back: () => {
        if (this.dropped()) return Promise.resolve(fail('offline', 'no connection'));
        this.backs += 1;
        if (this.trail.length < 2) return Promise.resolve(fail('service', 'no', 'nothing-behind', 409));
        this.trail.pop();
        return this.answer();
      },
      trail: () => this.readTrail(),
      knowledge: (id) =>
        Promise.resolve(
          this.knowledgeDown
            ? fail<never>('offline', 'no connection')
            : PAGE.includes(id)
              ? fail<never>('service', 'no', 'not-found', 404)
              : ok(knowledgeView(id === OLD_A ? A : id)),
        ),
    }),
  );
}

/**
 * A journey over a fresh fake service that has heard the dry answer and learnt that the stars of `learnt`
 * (P and Q by default) are not its own.
 */
export async function pageTrail(learnt: readonly KnowledgeId[] = PAGE): Promise<{
  service: FakeService;
  journey: Journey;
  stars: StarStore;
  fly: (...stars: KnowledgeId[]) => Promise<void>;
  back: () => Promise<KnowledgeId | null>;
}> {
  const service = new FakeService();
  await service.api.sky();
  await service.api.ask('q', 'send');
  for (const id of learnt) await service.api.knowledge(id);
  const bench = new Bench();
  const journey = bench.make(service.api);
  journey.enter(theSky);
  return {
    service,
    journey,
    stars: bench.stars,
    fly: async (...stars) => {
      for (const star of stars) {
        await journey.flyTo(star);
        land(journey);
      }
    },
    back: async () => {
      await journey.back();
      land(journey);
      return journey.standingAt.value;
    },
  };
}
