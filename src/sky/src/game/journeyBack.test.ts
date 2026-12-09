import { beforeEach, describe, expect, it } from 'vitest';
import { arrival, Bench, flush, flyOk, land, sky } from './journeyTesting';
import type { Journey } from './journey';
import type { Arrival, KnowledgeId } from './model';
import { fail, ok, type Result } from './result';
import { stubApi } from './testing';

let bench: Bench;

beforeEach(() => {
  bench = new Bench();
});

/** A service that keeps the trail as a list: a flight adds a star, «Назад» takes the last one off. */
function trailService(): { journey: Journey; backs: () => number } {
  const trail: KnowledgeId[] = [];
  let backs = 0;
  const journey = bench.make(
    stubApi({
      fly: (to) => {
        trail.push(to);
        return Promise.resolve(ok(arrival(to, trail.at(-2) ?? null)));
      },
      back: () => {
        backs += 1;
        if (trail.length < 2)
          return Promise.resolve(fail('service', 'Позади ничего нет', 'nothing-behind', 409));
        trail.pop();
        const at = trail.at(-1) ?? 0;
        return Promise.resolve(ok(arrival(at, trail.at(-2) ?? null)));
      },
    }),
  );
  return { journey, backs: () => backs };
}

describe('«Назад» pressed again before the service answered', () => {
  it('goes back twice: the second goes on from where the first came', async () => {
    const { journey } = trailService();
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    await journey.flyTo(3);
    land(journey);
    void journey.back();
    void journey.back();
    await flush();
    expect(journey.standingAt.value).toBe(1);
    expect(journey.cameFrom.value).toBeNull();
  });

  it('stands where the service stands when the second finds nothing behind', async () => {
    const { journey } = trailService();
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    land(journey);
    void journey.back();
    void journey.back();
    await flush();
    expect(journey.standingAt.value).toBe(1);
    expect(journey.cameFrom.value).toBeNull();
    expect(journey.level.value).toBe('constellation');
  });
});

describe('a refused flight', () => {
  it('is undone before a «Назад» pressed meanwhile, which then asks the service nothing', async () => {
    let refuse: (r: Result<Arrival>) => void = () => undefined;
    let backs = 0;
    const journey = bench.make(
      stubApi({
        fly: (to) =>
          to === 99
            ? new Promise((resolve) => {
                refuse = resolve;
              })
            : flyOk(to),
        back: () => {
          backs += 1;
          return Promise.resolve(ok(arrival(1, null)));
        },
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    land(journey);
    void journey.flyTo(99, { id: 99, name: 'Область', kind: null });
    void journey.back();
    // The flight is sent once the write queue reaches it.
    await flush();
    refuse(fail<Arrival>('service', 'нет', 'not-found', 404));
    await flush();
    expect(journey.standingAt.value).toBe(1);
    expect(bench.stars.get(99)).toBeUndefined();
    expect(backs).toBe(0);
    // The next «Назад» is the author's own again.
    land(journey);
    await journey.back();
    expect(backs).toBe(1);
  });

  it('to a star the sky already shows puts the traveller back and keeps the star', async () => {
    const journey = bench.make(
      stubApi({
        fly: (to) => (to === 2 ? Promise.resolve(fail('service', 'нет', 'not-found', 404)) : flyOk(to)),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    land(journey);
    await journey.flyTo(2);
    expect(journey.notice.value).toBe('flight-refused');
    expect(journey.standingAt.value).toBe(1);
    expect(bench.stars.get(2)).toBeDefined();
  });
});
