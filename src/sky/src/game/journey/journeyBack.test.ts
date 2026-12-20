import { beforeEach, describe, expect, it } from 'vitest';
import { arrival, Bench, flush, flyOk, land, sky } from './journeyTesting';
import type { Journey } from './journey';
import type { Arrival, KnowledgeId } from '../core/model';
import { fail, ok, type Result } from '../core/result';
import { knowledgeView, stubApi } from '../core/testing';

let bench: Bench;

beforeEach(() => {
  bench = new Bench();
});

/**
 * A service that keeps the trail as a list: a flight adds a star, «Назад» takes the last one off. A flight
 * to a knowledge in `refused` is refused (404).
 */
function trailService(refused: readonly KnowledgeId[] = []): {
  journey: Journey;
  backs: () => number;
  trail: KnowledgeId[];
} {
  const trail: KnowledgeId[] = [];
  let backs = 0;
  const journey = bench.make(
    stubApi({
      fly: (to) => {
        if (refused.includes(to)) return Promise.resolve(fail('service', 'нет', 'not-found', 404));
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
      knowledge: (id) => Promise.resolve(ok(knowledgeView(id))),
      trail: () => Promise.resolve(ok({ standingAt: trail.at(-1) ?? null, cameFrom: trail.at(-2) ?? null })),
    }),
  );
  return { journey, backs: () => backs, trail };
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

describe('«Назад» with nothing behind (BUG-007)', () => {
  it('after the first flight of an empty trail draws back without asking the service', async () => {
    const { journey, backs } = trailService();
    journey.enter(sky);
    await flush();
    await journey.flyTo(1);
    land(journey);
    await journey.back();
    expect(backs()).toBe(0);
    expect(journey.standingAt.value).toBe(1);
    expect(journey.level.value).toBe('constellation');
  });

  it('pressed before the first flight of an empty trail is answered, draws back without asking the service', async () => {
    const { journey, backs } = trailService();
    journey.enter(sky);
    await flush();
    const flight = journey.flyTo(1);
    const back = journey.back();
    await flight;
    land(journey);
    await back;
    expect(backs()).toBe(0);
  });

  it('after a «Назад» that left nobody behind draws back without asking the service', async () => {
    const { journey, backs } = trailService();
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    land(journey);
    await journey.back();
    expect(backs()).toBe(1);
    expect(journey.cameFrom.value).toBeNull();
    land(journey);
    await journey.back();
    expect(backs()).toBe(1);
    expect(journey.standingAt.value).toBe(1);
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
    journey.enter({ ...sky, standingAt: 3 });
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

describe('a refused flight among other moves', () => {
  const made = { name: 'Область', kind: null };

  it('after a «Назад» it was pressed behind: the traveller stands where the service is', async () => {
    const { journey, trail } = trailService([99]);
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    await journey.flyTo(3);
    land(journey);
    void journey.back();
    void journey.flyTo(99, { id: 99, ...made });
    await flush();
    expect(trail).toEqual([1, 2]);
    expect(journey.standingAt.value).toBe(2);
    expect(journey.cameFrom.value).toBe(1);
  });

  it('with a «Назад» and another flight pressed behind it: the «Назад» asks nothing', async () => {
    const { journey, trail, backs } = trailService([99]);
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    land(journey);
    void journey.flyTo(99, { id: 99, ...made });
    void journey.back();
    void journey.flyTo(3);
    await flush();
    expect(backs()).toBe(0);
    expect(trail).toEqual([1, 2, 3]);
    expect(journey.standingAt.value).toBe(3);
    expect(journey.cameFrom.value).toBe(2);
  });

  it('twice in a row: the traveller does not stay on the first refused star', async () => {
    const { journey } = trailService([98, 99]);
    journey.enter(sky);
    await journey.flyTo(1);
    land(journey);
    void journey.flyTo(99, { id: 99, ...made });
    void journey.flyTo(98, { id: 98, ...made });
    await flush();
    expect(journey.standingAt.value).toBe(1);
    expect(bench.stars.get(98)).toBeUndefined();
    expect(bench.stars.get(99)).toBeUndefined();
  });

  it('to a star the sky shows takes back only its own thread', async () => {
    const { journey } = trailService([3]);
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    // The route of the sky joins 2 and 3 too: only the trail's own thread is counted.
    const joins = (): number => bench.stars.threads().filter((t) => t.from === 2 && t.to === 3).length;
    const route = joins();
    await journey.flyTo(3);
    expect(joins()).toBe(route);
  });

  it('twice in a row before the service said where it is: the trail tells', async () => {
    const { journey } = trailService([98, 99]);
    journey.enter(sky);
    const start = { ...journey.traveller };
    void journey.flyTo(99, { id: 99, ...made });
    void journey.flyTo(98, { id: 98, ...made });
    await flush();
    expect(journey.standingAt.value).toBeNull();
    expect({ ...journey.traveller }).toEqual(start);
    expect(bench.stars.get(98)).toBeUndefined();
    expect(bench.stars.get(99)).toBeUndefined();
  });
});

describe('«Назад» pressed before a flight was answered', () => {
  it('shows the star flown to when the service has nothing behind it', async () => {
    const { journey } = trailService();
    journey.enter(sky);
    void journey.flyTo(1);
    land(journey);
    void journey.back();
    await flush();
    expect(journey.standingAt.value).toBe(1);
    expect(journey.knowledge.value?.star.id).toBe(1);
  });
});
