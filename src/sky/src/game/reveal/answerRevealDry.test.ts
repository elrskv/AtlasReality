import { describe, expect, it } from 'vitest';
import { FakeStore, track } from './answerRevealFakes';
import { Bench, flush } from '../journey/journeyTesting';
import type { AnsweredQuestion, SkySnapshot } from '../core/model';
import { A, B, dry, FakeService, P, pageTrail, X } from '../journey/pageTrailTesting';
import { RevealBench } from './revealTesting';
import { starInfo } from '../core/testing';
import { UnsavedRoutes } from '../answer/unsavedRoutes';

// Plan item 4 and the test list «След пробной страницы»: the trial answer comes back after a reload with its
// stars that exist only in the rolled-back answer; the transfer to them writes nothing to the service.

const sky: SkySnapshot = { constellations: [], stars: [starInfo(X)], standingAt: null };

async function reload(adopt: boolean): Promise<{ service: FakeService; b: RevealBench; store: FakeStore }> {
  const service = new FakeService();
  const store = new FakeStore();
  store.record = { questionId: dry.id, revealed: false, answer: dry };
  const adoptDry = (answer: AnsweredQuestion): void => {
    service.api.adoptDry(answer);
  };
  const b = new RevealBench(service.api, store, { keepAnswer: true }, adopt ? adoptDry : undefined);
  const back = await b.director.restore(sky);
  expect(back).toEqual({ answer: dry, unfinished: true });
  b.journey.enter(sky);
  const laid = await new UnsavedRoutes(service.api).onto(sky, dry);
  const done = track(b.director.laid(laid.sky, laid.questionId));
  await b.frames(5);
  expect(done.done).toBe(true);
  return { service, b, store };
}

describe('a trial answer that was not revealed to the end, after a reload', () => {
  it('carries the author to its first star, which only the rolled-back answer has, without the service', async () => {
    const { service, b, store } = await reload(true);
    expect(b.journey.standingAt.value).toBe(P);
    expect(service.trail).toEqual([]);
    expect(b.journey.notice.value).toBeNull();
    expect(store.record).toEqual({ questionId: dry.id, revealed: true, answer: dry });
  });

  it('would ask the service and be refused if the page had not been told of the answer', async () => {
    const { b } = await reload(false);
    expect(b.journey.notice.value).toBe('flight-refused');
    expect(b.journey.standingAt.value).not.toBe(P);
  });
});

describe('the transfer over stars the service does not know', () => {
  it('flies to such a star in the time of the approach and writes nothing to the service', async () => {
    const { service, journey } = await pageTrail();
    void journey.flyTo(P, undefined, { seconds: 1 });
    const landed = track(journey.landed());
    for (let t = 0; t < 1.1; t += 1 / 30) journey.update(1 / 30);
    await flush();
    expect(landed.done).toBe(true);
    expect(journey.standingAt.value).toBe(P);
    expect(service.trail).toEqual([]);
  });

  it('flies on inside the stretch begun, to a star the service knows, without the service', async () => {
    const { service, journey, fly } = await pageTrail();
    await fly(X, A);
    expect(service.trail).toEqual([X, A]);
    await journey.flyTo(P, undefined, { seconds: 1 });
    await journey.flyTo(B, undefined, { seconds: 1 });
    expect(journey.standingAt.value).toBe(B);
    expect(service.trail).toEqual([X, A]);
  });

  it('is a flight of the usual time when no time is given', async () => {
    const { journey } = await pageTrail();
    void journey.flyTo(P);
    const landed = track(journey.landed());
    for (let t = 0; t < 1.1; t += 1 / 30) journey.update(1 / 30);
    await flush();
    expect(landed.done).toBe(false);
  });
});

describe('PageApi.adoptDry', () => {
  it('makes the page know the names of the answer, so that a 404 marks its stars as the page’s own', async () => {
    const bench = new Bench();
    const service = new FakeService();
    service.api.adoptDry(dry);
    // The first reading is the service's 404, which marks the star; from then on the page answers for it.
    const first = await service.api.knowledge(P);
    expect(first.ok).toBe(false);
    const view = await service.api.knowledge(P);
    expect(view.ok && view.value.pageOnly).toBe(true);
    expect(bench.stars.all()).toEqual([]);
  });
});
