// BUG-017, criterion 11: a knowledge an unkept answer made was rolled back with it; the service does not
// know it. Its star is still flown to — on the page only, asking the service nothing — and «Назад» from it
// comes back on the page.

import { beforeEach, describe, expect, it } from 'vitest';
import { answered } from './askingTesting';
import { Bench, flush, flyOk, land, sky } from './journeyTesting';
import type { AnsweredQuestion, KnowledgeId, SkySnapshot } from './model';
import { withPageStars } from './pageStars';
import type { AtlasApi } from './ports';
import { fail, ok } from './result';
import { knowledgeView, starInfo, stubApi } from './testing';

/** A dry answer naming star 77, which it made and which was rolled back with it. */
const dry: AnsweredQuestion = {
  ...answered(900, 'Отчего бывают приливы?', 1_000),
  route: [
    { knowledge: 1, name: 'star 1', why: 'on the sky' },
    { knowledge: 77, name: 'Приливное трение', why: 'made and rolled back' },
  ],
};

/** The sky with the answer laid: star 77 is on it by its name. */
const laid: SkySnapshot = { ...sky, stars: [...sky.stars, { ...starInfo(77, 0), name: 'Приливное трение' }] };

let bench: Bench;
let flights: KnowledgeId[];
let backs: number;
let api: AtlasApi;
/** The service cannot be reached for a knowledge other than 77. */
let offline: boolean;

beforeEach(async () => {
  bench = new Bench();
  flights = [];
  backs = 0;
  offline = false;
  api = withPageStars(
    stubApi({
      ask: () => Promise.resolve(ok(dry)),
      trail: () => Promise.resolve(ok({ standingAt: null, cameFrom: null })),
      fly: (to) => {
        flights.push(to);
        return to === 77 ? Promise.resolve(fail('service', 'нет', 'not-found', 404)) : flyOk(to);
      },
      back: () => {
        backs += 1;
        return flyOk(1);
      },
      knowledge: (id) =>
        Promise.resolve(
          id === 77
            ? fail<never>('service', 'нет', 'not-found', 404)
            : offline
              ? fail<never>('offline', 'нет связи')
              : ok(knowledgeView(id)),
        ),
    }),
  );
  // What asking does: the answer comes, and the sky asks for its stars it lacks.
  await api.ask('Отчего бывают приливы?', 'send');
  await api.knowledge(77);
});

describe('a star the service does not know (BUG-017)', () => {
  it('is flown to on the page: the service is not asked, the star is shown by its name, without ways', async () => {
    const journey = bench.make(api);
    journey.enter(laid);
    await journey.flyTo(1);
    land(journey);
    await journey.flyTo(77);
    land(journey);
    expect(flights).toEqual([1]);
    expect(journey.standingAt.value).toBe(77);
    expect(journey.cameFrom.value).toBe(1);
    expect(journey.notice.value).toBeNull();
    expect(journey.knowledge.value).toMatchObject({
      star: { id: 77, name: 'Приливное трение' },
      ways: [],
      fogCount: 0,
      card: null,
    });
  });

  it('is left by «Назад» on the page too: back to the star flown from, where the service still has the author', async () => {
    const journey = bench.make(api);
    journey.enter(laid);
    await journey.flyTo(1);
    land(journey);
    const cameBefore = journey.cameFrom.value;
    await journey.flyTo(77);
    land(journey);
    await journey.back();
    await flush();
    expect(backs).toBe(0);
    expect(journey.standingAt.value).toBe(1);
    expect(journey.cameFrom.value).toBe(cameBefore);
    expect(journey.knowledge.value?.star.id).toBe(1);
  });

  it('is flown from as any star, the service still not asked until «Назад» comes back past it', async () => {
    const journey = bench.make(api);
    journey.enter(laid);
    await journey.flyTo(77);
    land(journey);
    await journey.flyTo(2);
    land(journey);
    expect(journey.standingAt.value).toBe(2);
    expect(journey.knowledge.value?.star.id).toBe(2);
    await journey.back();
    land(journey);
    expect(journey.standingAt.value).toBe(77);
    expect(flights).toEqual([]);
    expect(backs).toBe(0);
  });

  it('stays on the trail when the author flies on from it to a star the service knows', async () => {
    const journey = bench.make(api);
    journey.enter(laid);
    await journey.flyTo(1);
    land(journey);
    await journey.flyTo(77);
    land(journey);
    await journey.flyTo(2);
    land(journey);
    expect(journey.cameFrom.value).toBe(77);
    // «Назад» from 2 comes to 77 and then to 1; the service, never asked to fly, is not asked back.
    await journey.back();
    land(journey);
    expect(journey.standingAt.value).toBe(77);
    expect(journey.cameFrom.value).toBe(1);
    expect(journey.knowledge.value?.star.name).toBe('Приливное трение');
    await journey.back();
    land(journey);
    expect(journey.standingAt.value).toBe(1);
    expect(backs).toBe(0);
    expect(flights).toEqual([1]);
  });

  it('keeps its place when the star behind it cannot be read: the next «Назад» tries the same again', async () => {
    const journey = bench.make(api);
    journey.enter(laid);
    await journey.flyTo(1);
    land(journey);
    await journey.flyTo(77);
    land(journey);
    offline = true;
    await journey.back();
    land(journey);
    expect(journey.standingAt.value).toBe(77);
    offline = false;
    await journey.back();
    land(journey);
    expect(journey.standingAt.value).toBe(1);
    expect(backs).toBe(0);
  });

  it('has nothing behind it when it was the first star flown to', async () => {
    expect(await api.fly(77)).toMatchObject({
      ok: true,
      value: { trail: { standingAt: 77, cameFrom: null } },
    });
    expect(await api.back()).toMatchObject({ ok: false, error: { code: 'nothing-behind' } });
    expect(backs).toBe(0);
  });

  it('is not one when the service only failed to answer for it: the flight goes to the service', async () => {
    const flaky = withPageStars(
      stubApi({
        ask: () => Promise.resolve(ok(dry)),
        fly: (to) => {
          flights.push(to);
          return flyOk(to);
        },
        knowledge: () => Promise.resolve(fail<never>('offline', 'нет связи')),
      }),
    );
    await flaky.ask('Отчего бывают приливы?', 'send');
    await flaky.knowledge(77);
    const journey = bench.make(flaky);
    journey.enter(laid);
    await journey.flyTo(77);
    expect(flights).toEqual([77]);
  });
});
