import { describe, expect, it } from 'vitest';
import { track } from './answerRevealFakes';
import { fail, ok } from '../core/result';
import { arrival } from '../journey/journeyTesting';
import { ANSWER_7, laidSky, RevealBench, slowFlights, writingApi } from './revealTesting';
import { emptySky } from '../core/testing';

const noRoute = { ...laidSky(), constellations: [] };

describe('the reveal over the real journey, camera and spark', () => {
  it('shows the constellation and carries the author to its first star in the time of the reveal', async () => {
    const flown: number[] = [];
    const b = new RevealBench(writingApi(flown));
    b.journey.enter(emptySky);
    const done = track(b.arrive());
    await b.frames(1);
    expect(b.reveal.phase).toBe('parting');
    expect(b.journey.level.value).toBe('constellation');
    expect(b.gate.phase.value).toBe('parting');
    expect(b.bench.stars.isVeiled(2)).toBe(true);
    await b.frames(1.5);
    expect(b.bench.stars.all().map((star) => star.id)).toEqual(expect.arrayContaining([1, 2, 3]));
    expect(b.reveal.phase).toBe('approach');
    expect(flown).toEqual([1]);
    await b.frames(1.25);
    expect(done.done).toBe(true);
    expect(b.reveal.phase).toBe('done');
    expect(b.bench.camera.gliding).toBe(false);
    expect(b.journey.standingAt.value).toBe(1);
    expect(b.journey.travellerShown).toBe(true);
    expect(b.bench.choice.current).toEqual({ questionId: 7, step: 0 });
    expect(b.store.record).toEqual({ questionId: 7, revealed: true });
    expect(b.gate.phase.value).toBe('done');
  });

  it('flies the transfer in the time of the approach: a second, not the usual 1.4', async () => {
    const b = new RevealBench(writingApi([]));
    b.journey.enter(emptySky);
    void b.arrive();
    await b.frames(2.5 + 0.5);
    expect(b.journey.travellerShown).toBe(true);
    await b.frames(0.75);
    expect(b.reveal.phase).toBe('done');
  });

  it('takes half a second in all with reduced motion, camera to the constellation and approach included', async () => {
    const flown: number[] = [];
    const b = new RevealBench(writingApi(flown), undefined, { reduced: true });
    b.journey.enter(emptySky);
    const done = track(b.arrive());
    await b.frames(0.75);
    expect(done.done).toBe(true);
    expect(flown).toEqual([1]);
    expect(b.bench.camera.gliding).toBe(false);
  });

  it('takes twenty seconds of spreading with ?debug, and the usual second to approach', async () => {
    const b = new RevealBench(writingApi([]), undefined, { slow: true, reduced: true });
    b.journey.enter(emptySky);
    const done = track(b.arrive());
    await b.frames(15);
    expect(b.reveal.phase).toBe('parting');
    await b.frames(8);
    expect(done.done).toBe(true);
  });

  it('goes straight to the approach on a skip, and flies once', async () => {
    const flown: number[] = [];
    const b = new RevealBench(writingApi(flown));
    b.journey.enter(emptySky);
    const done = track(b.arrive());
    await b.frames(0.5);
    expect(b.director.skip()).toBe(true);
    expect(b.reveal.phase).toBe('approach');
    expect(b.bench.stars.isVeiled(3)).toBe(false);
    await b.frames(1.25);
    expect(done.done).toBe(true);
    expect(flown).toEqual([1]);
    expect(b.director.skip()).toBe(false);
  });

  it('does not wait for the service: the reveal is done when the camera has come, the word comes later', async () => {
    const flown: number[] = [];
    const slow = slowFlights(flown);
    const b = new RevealBench(slow.api);
    b.journey.enter(emptySky);
    const done = track(b.arrive());
    await b.frames(4);
    expect(done.done).toBe(true);
    expect(b.store.record).toEqual({ questionId: 7, revealed: true });
    expect(b.journey.notice.value).toBeNull();
    slow.answer(ok(arrival(1, null)));
    await b.frames(0.25);
    expect(b.journey.standingAt.value).toBe(1);
    expect(b.journey.notice.value).toBeNull();
  });

  it('is done also when the service refuses the flight (4xx): the camera goes back, the notice tells', async () => {
    const api = writingApi([], { fly: () => Promise.resolve(fail('service', 'нет', 'not-found', 404)) });
    const b = new RevealBench(api);
    b.journey.enter(emptySky);
    await b.frames(8);
    const where = b.bench.camera.orbit();
    const done = track(b.arrive());
    await b.frames(5);
    expect(done.done).toBe(true);
    expect(b.journey.notice.value).toBe('flight-refused');
    expect(b.store.record?.revealed).toBe(true);
    // The camera goes back to where the author was when the answer came, not to the framing of the gather.
    await b.frames(12);
    expect(b.journey.standingAt.value).toBeNull();
    const back = b.bench.camera.orbit();
    expect(back.distance).toBeCloseTo(where.distance, 0);
    expect(back.target[0]).toBeCloseTo(where.target[0], 0);
    expect(back.target[1]).toBeCloseTo(where.target[1], 0);
    expect(back.target[2]).toBeCloseTo(where.target[2], 0);
  });

  it('is done when the service does not confirm the flight (no connection): the flight stays, the notice tells', async () => {
    const api = writingApi([], { fly: () => Promise.resolve(fail('offline', 'нет связи')) });
    const b = new RevealBench(api);
    b.journey.enter(emptySky);
    const done = track(b.arrive());
    await b.frames(5);
    expect(done.done).toBe(true);
    expect(b.journey.notice.value).toBe('flight-not-written');
    expect(b.journey.standingAt.value).toBe(1);
  });

  it('makes no flight when the author stands at the first star already, and still shows the route', async () => {
    const flown: number[] = [];
    const b = new RevealBench(writingApi(flown));
    b.journey.enter(laidSky(1));
    const done = track(b.arrive(laidSky(1)));
    // The camera still glides to the star the sky was entered at: the reveal waits for it, then runs.
    await b.frames(12);
    expect(done.done).toBe(true);
    expect(flown).toEqual([]);
    expect(b.bench.stars.isVeiled(1)).toBe(false);
    expect(b.bench.choice.current).toEqual({ questionId: 7, step: 0 });
    expect(b.store.record?.revealed).toBe(true);
  });
});

describe('the reveal waits for what the author is doing', () => {
  it('holds the answer while a flight is under way, then shows it and carries the author on', async () => {
    const flown: number[] = [];
    const b = new RevealBench(writingApi(flown));
    b.journey.enter(noRoute);
    void b.journey.flyTo(4);
    const done = track(b.arrive());
    await b.frames(0.5);
    expect(b.reveal.phase).toBe('held');
    expect(b.director.ready.value).toBe(true);
    await b.frames(10);
    expect(done.done).toBe(true);
    expect(flown).toEqual([4, 1]);
  });

  it('holds the answer while a card is open, and goes on when it is closed', async () => {
    const b = new RevealBench(writingApi([]));
    b.journey.enter(noRoute);
    b.journey.openCard(2);
    const done = track(b.arrive());
    await b.frames(3);
    expect(b.reveal.phase).toBe('held');
    expect(b.bench.stars.isVeiled(2)).toBe(false);
    b.journey.closeCard();
    await b.frames(5);
    expect(done.done).toBe(true);
  });
});

describe('a reload in the middle of the reveal', () => {
  it('shows it again from the record, with the stars out of sight from the first frame, and flies once', async () => {
    const flown: number[] = [];
    const first = new RevealBench(writingApi(flown), undefined, {});
    first.journey.enter(noRoute);
    void first.arrive();
    await first.frames(0.5);
    expect(first.store.record).toEqual({ questionId: 7, revealed: false, laid: true });

    const sky = laidSky();
    const second = new RevealBench(
      { ...writingApi(flown), question: () => Promise.resolve(ok(ANSWER_7)) },
      first.store,
    );
    const back = await second.director.restore(sky);
    expect(back).toEqual({ answer: ANSWER_7, unfinished: true });
    expect(second.bench.stars.isVeiled(2)).toBe(true);
    second.journey.enter(sky);
    expect(second.bench.stars.all().map((star) => star.id)).toEqual([4]);
    const done = track(second.director.laid(sky, 7));
    await second.frames(5);
    expect(done.done).toBe(true);
    expect(flown).toEqual([1]);
    expect(second.store.record).toEqual({ questionId: 7, revealed: true });
  });

  it('does not fly twice when the reload comes after the flight began: the trail has the star already', async () => {
    const flown: number[] = [];
    const first = new RevealBench(writingApi(flown));
    first.journey.enter(noRoute);
    void first.arrive();
    await first.frames(2.75);
    expect(flown).toEqual([1]);
    expect(first.store.record?.revealed).toBe(false);

    const sky = laidSky(1);
    const second = new RevealBench(
      { ...writingApi(flown), question: () => Promise.resolve(ok(ANSWER_7)) },
      first.store,
    );
    const back = await second.director.restore(sky);
    expect(back?.unfinished).toBe(true);
    second.journey.enter(sky);
    const done = track(second.director.laid(sky, 7));
    await second.frames(12);
    expect(done.done).toBe(true);
    expect(flown).toEqual([1]);
  });

  it('forgets a record whose question is not on the sky, and one that was shown to the end shows no more', async () => {
    const api = { ...writingApi([]), question: () => Promise.resolve(ok(ANSWER_7)) };
    const gone = new RevealBench(api);
    gone.store.record = { questionId: 7, revealed: false };
    expect(await gone.director.restore(emptySky)).toBeNull();
    expect(gone.store.record).toBeNull();
    const shown = new RevealBench(api);
    shown.store.record = { questionId: 7, revealed: true };
    expect(await shown.director.restore(laidSky())).toEqual({ answer: ANSWER_7, unfinished: false });
    expect(shown.bench.stars.isVeiled(1)).toBe(false);
  });
});
