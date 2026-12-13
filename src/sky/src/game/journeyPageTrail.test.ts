// BUG-017, criterion 6 over stars the service does not know: «Назад» walks the trail the author saw, and
// the service's trail stays in step with it — over a fake service that keeps its trail as B001 does (a
// flight to the star it stands at adds nothing) and can lose an answer after it wrote.

import { beforeEach, describe, expect, it } from 'vitest';
import { answered } from './askingTesting';
import { Bench, land } from './journeyTesting';
import type { AnsweredQuestion, Arrival, KnowledgeId, SkySnapshot } from './model';
import { withPageStars } from './pageStars';
import { fail, ok, type Result } from './result';
import { knowledgeView, starInfo, stubApi } from './testing';
import type { Journey } from './journey';

/** P (77) and Q (78) were made by a dry answer and rolled back with it. */
const PAGE = [77, 78];
const X = 1;
const A = 2;
const B = 3;
const C = 4;
const P = 77;

const dry: AnsweredQuestion = {
  ...answered(900, 'q', 1_000),
  route: [
    { knowledge: P, name: 'P', why: '' },
    { knowledge: 78, name: 'Q', why: '' },
  ],
};

const theSky: SkySnapshot = {
  constellations: [{ questionId: 1, question: 'q', steps: [X, A, B, C] }],
  stars: [X, A, B, C, ...PAGE].map((id) => starInfo(id)),
  standingAt: null,
};

/** The service's trail, B001: a flight adds the star unless it stands there; «Назад» takes the last off. */
class FakeService {
  readonly trail: KnowledgeId[] = [];
  backs = 0;
  /** The next write is done, but its answer does not come back. */
  loseNext = false;

  private answer(): Promise<Result<Arrival>> {
    const at = this.trail.at(-1) ?? 0;
    const arrival: Arrival = {
      trail: { standingAt: at, cameFrom: this.trail.at(-2) ?? null },
      knowledge: knowledgeView(at),
      firstVisit: false,
    };
    if (!this.loseNext) return Promise.resolve(ok(arrival));
    this.loseNext = false;
    return Promise.resolve(fail('offline', 'нет связи'));
  }

  readonly api = withPageStars(
    stubApi({
      ask: () => Promise.resolve(ok(dry)),
      fly: (to) => {
        if (PAGE.includes(to)) return Promise.resolve(fail('service', 'нет', 'not-found', 404));
        if (this.trail.at(-1) !== to) this.trail.push(to);
        return this.answer();
      },
      back: () => {
        this.backs += 1;
        if (this.trail.length < 2) return Promise.resolve(fail('service', 'нет', 'nothing-behind', 409));
        this.trail.pop();
        return this.answer();
      },
      trail: () =>
        Promise.resolve(ok({ standingAt: this.trail.at(-1) ?? null, cameFrom: this.trail.at(-2) ?? null })),
      knowledge: (id) =>
        Promise.resolve(
          PAGE.includes(id) ? fail<never>('service', 'нет', 'not-found', 404) : ok(knowledgeView(id)),
        ),
    }),
  );
}

let service: FakeService;
let journey: Journey;

const fly = async (...stars: KnowledgeId[]): Promise<void> => {
  for (const star of stars) {
    await journey.flyTo(star);
    land(journey);
  }
};
const back = async (): Promise<KnowledgeId | null> => {
  await journey.back();
  land(journey);
  return journey.standingAt.value;
};

beforeEach(async () => {
  service = new FakeService();
  await service.api.ask('q', 'send');
  for (const id of PAGE) await service.api.knowledge(id);
  journey = new Bench().make(service.api);
  journey.enter(theSky);
});

describe('«Назад» over stars the service does not know (BUG-017)', () => {
  it('back from a star flown to again from the page: the service, standing there already, is not moved', async () => {
    await fly(X, A, P, A);
    expect(journey.cameFrom.value).toBe(P);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('a star flown to again later keeps the star the author really came from', async () => {
    await fly(A, P, B, C, B);
    expect(journey.cameFrom.value).toBe(C);
    expect(await back()).toBe(C);
    expect(service.trail).toEqual([A, B, C]);
    expect(await back()).toBe(B);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([A]);
    expect(await back()).toBe(A);
  });

  it('a «Назад» the service did but whose answer was lost is not asked of it again', async () => {
    await fly(X, A, P, B);
    service.loseNext = true;
    expect(await back()).toBe(B);
    expect(journey.notice.value).toBe('back-failed');
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(P);
    expect(service.backs).toBe(1);
    expect(await back()).toBe(A);
    expect(await back()).toBe(X);
    expect(service.trail).toEqual([X]);
  });

  it('a flight the service wrote but whose answer was lost is taken back from the service', async () => {
    await fly(X, A, P);
    service.loseNext = true;
    await fly(B);
    expect(journey.standingAt.value).toBe(B);
    expect(service.trail).toEqual([X, A, B]);
    expect(await back()).toBe(P);
    expect(service.trail).toEqual([X, A]);
    expect(await back()).toBe(A);
  });
});
