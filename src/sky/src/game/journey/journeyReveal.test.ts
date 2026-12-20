import { beforeEach, describe, expect, it } from 'vitest';
import type { Journey } from './journey';
import { arrival, Bench, flush, land, sky } from './journeyTesting';
import type { Arrival } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { fail, ok, type Result } from '../core/result';
import { burns, type StarStore } from '../sky/stars';
import { stubApi } from '../core/testing';

// The flash of a star caught on the author's eyes (spec F001, clarification 22): it waits dim for the
// service's answer to the flight, and catches fire only where the service wrote a first visit.

let bench: Bench;
let stars: StarStore;
const make = (api: AtlasApi): Journey => bench.make(api);

beforeEach(() => {
  bench = new Bench();
  ({ stars } = bench);
});

describe("a star caught on the author's eyes", () => {
  it('sets a star alight once, when the answer of the flight comes after the landing', async () => {
    let answer: (value: Result<Arrival>) => void = () => undefined;
    const journey = make(stubApi({ fly: () => new Promise((resolve) => (answer = resolve)) }));
    journey.enter(sky);
    const flying = journey.flyTo(2);
    await flush();
    land(journey);
    const landed = stars.get(2);
    expect(landed !== undefined && burns(landed)).toBe(false);
    answer(ok(arrival(2, null)));
    await flying;
    const lit = stars.get(2);
    expect(lit !== undefined && burns(lit)).toBe(true);
    expect(lit?.kindled).toBe(true);
  });

  it('keeps a star dim through a failed flight while another flight to it waits', async () => {
    const answers: ((value: Result<Arrival>) => void)[] = [];
    const journey = make(stubApi({ fly: () => new Promise((resolve) => answers.push(resolve)) }));
    journey.enter(sky);
    const flights = [journey.flyTo(2), journey.flyTo(3), journey.flyTo(2)];
    await flush();
    answers[0]?.(fail('offline', 'нет связи'));
    await flush();
    answers[1]?.(ok(arrival(3, null)));
    await flush();
    land(journey);
    const waiting = stars.get(2);
    expect(waiting !== undefined && burns(waiting)).toBe(false);
    answers[2]?.(ok(arrival(2, null)));
    await Promise.all(flights);
    const lit = stars.get(2);
    expect(lit !== undefined && burns(lit)).toBe(true);
    expect(lit?.kindled).toBe(true);
  });

  it('sets alight only the star landed on when the knowledge asked was merged, after its own wait', async () => {
    const answers: ((value: Result<Arrival>) => void)[] = [];
    const journey = make(stubApi({ fly: () => new Promise((resolve) => answers.push(resolve)) }));
    journey.enter(sky);
    const flights = [journey.flyTo(2), journey.flyTo(3)];
    await flush();
    // 2 was merged into 3: the visit is written to 3, whose own flight still waits.
    answers[0]?.(ok(arrival(3, null)));
    await flush();
    land(journey);
    const waiting = stars.get(3);
    expect(waiting !== undefined && burns(waiting)).toBe(false);
    answers[1]?.(ok({ ...arrival(3, 3), firstVisit: false }));
    await Promise.all(flights);
    const lit = stars.get(3);
    expect(lit !== undefined && burns(lit)).toBe(true);
    expect(lit?.kindled).toBe(true);
    expect(stars.get(2)?.kindled).toBeUndefined();
  });

  it('lets a new star landed on burn though a later flight to the asked one fails', async () => {
    const answers: ((value: Result<Arrival>) => void)[] = [];
    const journey = make(stubApi({ fly: () => new Promise((resolve) => answers.push(resolve)) }));
    journey.enter(sky);
    const flights = [journey.flyTo(2), journey.flyTo(3), journey.flyTo(2)];
    await flush();
    answers[0]?.(ok(arrival(70, null)));
    await flush();
    // The second flight to 2 still waits at 2.
    expect(stars.get(2)?.awaiting).toBe(1);
    answers[1]?.(ok(arrival(3, 70)));
    await flush();
    expect(answers).toHaveLength(3);
    answers[2]?.(fail('offline', 'нет связи'));
    await Promise.all(flights);
    land(journey);
    const landed = stars.get(70);
    expect(landed !== undefined && burns(landed)).toBe(true);
    expect(landed?.kindled).toBe(true);
    expect(stars.get(2)?.awaiting).toBeUndefined();
  });

  it('keeps a new star landed on dim until the spark arrives, however soon the answer comes', async () => {
    const journey = make(stubApi({ fly: () => Promise.resolve(ok(arrival(70, null))) }));
    journey.enter(sky);
    await journey.flyTo(2);
    const flying = stars.get(70);
    expect(flying !== undefined && burns(flying)).toBe(false);
    expect(flying?.kindled).toBe(true);
    land(journey);
    const arrived = stars.get(70);
    expect(arrived !== undefined && burns(arrived)).toBe(true);
  });

  it('lets a star burn without catching fire when the flight was not written', async () => {
    const journey = make(stubApi({ fly: () => Promise.resolve(fail('offline', 'нет связи')) }));
    journey.enter(sky);
    await journey.flyTo(2);
    land(journey);
    const landed = stars.get(2);
    expect(landed !== undefined && burns(landed)).toBe(true);
    expect(landed?.kindled).toBeUndefined();
  });

  it('does not set a star alight that the author first visited elsewhere', async () => {
    const journey = make(
      stubApi({ fly: (to) => Promise.resolve(ok({ ...arrival(to, null), firstVisit: false })) }),
    );
    journey.enter(sky);
    await journey.flyTo(2);
    land(journey);
    expect(stars.get(2)?.visited).toBe(true);
    expect(stars.get(2)?.kindled).toBeUndefined();
  });
});
