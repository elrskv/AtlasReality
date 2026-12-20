import { beforeEach, describe, expect, it } from 'vitest';
import type { CameraRig } from '../camera/camera';
import { fingerFly, fingerTap } from './fingers';
import type { Journey } from './journey';
import { arrival, Bench, flush, flyingApi, flyOk, land, sky } from './journeyTesting';
import type { Arrival } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { fail, ok } from '../core/result';
import type { StarStore } from '../sky/stars';
import { cardOf, knowledgeView, stubApi, way } from '../core/testing';
import { levelAt, STAR_DISTANCE } from '../camera/views';

let bench: Bench;
let stars: StarStore;
let camera: CameraRig;
const make = (api: AtlasApi): Journey => bench.make(api);

beforeEach(() => {
  bench = new Bench();
  ({ stars, camera } = bench);
});

describe('taps and hints', () => {
  it('flies on a click; on the phone a tap only names the star, even when it is named already', () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    fingerTap(journey, 2);
    expect(journey.hinted.value).toBe(2);
    expect(journey.standingAt.value).toBeNull();
    fingerTap(journey, 2);
    expect(journey.hinted.value).toBe(2);
    expect(journey.standingAt.value).toBeNull();
    journey.tap(3, 'mouse');
    expect(journey.standingAt.value).toBe(3);
    journey.hover(1);
    expect(journey.hinted.value).toBe(1);
    fingerTap(journey, null);
    expect(journey.hinted.value).toBeNull();
  });

  it('on the phone a double tap flies, and on the current star it opens the card with no flight', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    fingerFly(journey, null);
    expect(journey.standingAt.value).toBeNull();
    fingerFly(journey, 2);
    await flush();
    land(journey);
    expect(journey.standingAt.value).toBe(2);
    expect(journey.card.value).toBeNull();
    fingerFly(journey, 2);
    await flush();
    expect(journey.card.value).toBe(2);
    expect(journey.standingAt.value).toBe(2);
    expect(journey.flying).toBe(false);
  });

  it('on the phone a tap on the current star opens its card at rest, not during a flight', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    fingerTap(journey, 3);
    expect(journey.card.value).toBeNull();
    fingerFly(journey, 2);
    await flush();
    expect(journey.flying).toBe(true);
    fingerTap(journey, 2);
    expect(journey.card.value).toBeNull();
    expect(journey.hinted.value).toBe(2);
    land(journey);
    expect(journey.flying).toBe(false);
    fingerTap(journey, 2);
    expect(journey.card.value).toBe(2);
  });

  it('a pen names first and flies on its second tap, as before', () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    journey.tap(2, 'pen');
    expect(journey.hinted.value).toBe(2);
    expect(journey.standingAt.value).toBeNull();
    journey.tap(2, 'pen');
    expect(journey.standingAt.value).toBe(2);
  });

  it('opens and closes the card of a star or of the current one', async () => {
    const journey = make(flyingApi);
    journey.enter(sky);
    journey.openCard(null);
    expect(journey.card.value).toBeNull();
    await journey.flyTo(2);
    journey.openCard(null);
    expect(journey.card.value).toBe(2);
    journey.openCard(3);
    expect(journey.card.value).toBe(3);
    journey.closeCard();
    expect(journey.card.value).toBeNull();
  });
});

describe('the area of a way from the fog', () => {
  it('is asked on hover and shown while the way is named', async () => {
    const journey = make(
      stubApi({
        fly: (to) =>
          Promise.resolve(
            ok({ ...arrival(to, null), knowledge: knowledgeView(to, [way(10), way(11, 'cause')]) }),
          ),
        knowledge: (id) => Promise.resolve(ok({ ...knowledgeView(id), largeAreas: ['space'] as const })),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    journey.hover(10);
    expect(journey.hintedArea.value).toBeNull();
    await flush();
    expect(journey.hintedArea.value).toBe('space');
    journey.hover(11);
    expect(journey.hintedArea.value).toBeNull();
  });
});

describe('ways', () => {
  it('pages three at a time and switches to the atlas mode', async () => {
    // With a card, the explorer pages the card's links, not the first ways (article 11).
    const many = [way(30), way(31)];
    const links = [
      way(10, 'cause'),
      way(11, 'history'),
      way(12, 'structure'),
      way(13, 'application'),
      way(14),
    ];
    const journey = make(
      stubApi({
        fly: (to) =>
          Promise.resolve(
            ok({
              ...arrival(to, null),
              knowledge: knowledgeView(to, many, cardOf(links, { description: 'd' })),
            }),
          ),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    expect(journey.ways.value?.remaining).toBe(2);
    journey.moreWays();
    expect(journey.ways.value?.ways.map((w) => w.to)).toEqual([13, 14]);
    expect(stars.get(13)).toBeDefined();
    expect(stars.get(10)).toBeUndefined();
    journey.setMode('atlas');
    expect(journey.mode.value).toBe('atlas');
    expect(stars.get(10)).toBeDefined();
    expect(stars.get(30)).toBeUndefined();
  });
});

describe('«Назад»', () => {
  it('returns to the previous star', async () => {
    const journey = make(
      stubApi({
        fly: (to) => Promise.resolve(ok(arrival(to, to === 1 ? null : 1))),
        back: () => Promise.resolve(ok(arrival(1, null))),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    land(journey);
    await journey.back();
    expect(journey.standingAt.value).toBe(1);
    expect(journey.knowledge.value?.star.id).toBe(1);
  });

  it('draws back star → constellation → sky when nothing is behind', async () => {
    const journey = make(
      stubApi({
        fly: (to) => Promise.resolve(ok(arrival(to, null))),
        back: () => Promise.resolve(fail('service', 'Позади ничего нет', 'nothing-behind')),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(2);
    land(journey);
    await journey.back();
    land(journey);
    expect(levelAt(camera.distance)).toBe('constellation');
    await journey.back();
    land(journey);
    expect(levelAt(camera.distance)).toBe('sky');
  });

  it('tells when «Назад» failed for another reason', async () => {
    const journey = make(stubApi({ fly: flyOk, back: () => Promise.resolve(fail('offline', 'нет связи')) }));
    // Standing somewhere: a flight from nowhere would leave nothing behind (BUG-007).
    journey.enter({ ...sky, standingAt: 3 });
    await journey.flyTo(2);
    land(journey);
    await journey.back();
    expect(journey.notice.value).toBe('back-failed');
    // At once at the star before (the trail's `cameFrom`, 4), as the move is shown as done.
    expect(journey.standingAt.value).toBe(4);
  });

  it('draws back locally offline when the trail showed nothing behind and nothing was flown since', async () => {
    const journey = make(
      stubApi({
        knowledge: (id) => Promise.resolve(ok(knowledgeView(id))),
        trail: () => Promise.resolve(ok({ standingAt: 2, cameFrom: null })),
        back: () => Promise.resolve(fail('offline', 'нет связи')),
      }),
    );
    journey.enter({ ...sky, standingAt: 2 });
    await flush();
    land(journey);
    await journey.back();
    land(journey);
    expect(journey.notice.value).toBeNull();
    expect(levelAt(camera.distance)).toBe('constellation');
  });

  it('tells «Назад» failed offline after a flight, even if the trail showed nothing behind before it', async () => {
    const journey = make(
      stubApi({
        fly: flyOk,
        knowledge: (id) => Promise.resolve(ok(knowledgeView(id))),
        trail: () => Promise.resolve(ok({ standingAt: 2, cameFrom: null })),
        back: () => Promise.resolve(fail('offline', 'нет связи')),
      }),
    );
    journey.enter({ ...sky, standingAt: 2 });
    await flush();
    await journey.flyTo(3);
    land(journey);
    await journey.back();
    expect(journey.notice.value).toBe('back-failed');
    expect(journey.standingAt.value).toBe(4);
  });

  it('places the previous star beside the current one when the sky lacks it', async () => {
    const journey = make(stubApi({ fly: flyOk, back: () => Promise.resolve(ok(arrival(77, null))) }));
    journey.enter({ ...sky, standingAt: 3 });
    await journey.flyTo(4);
    land(journey);
    await journey.back();
    expect(journey.standingAt.value).toBe(77);
    expect(stars.get(77)).toBeDefined();
  });

  it('ignores a late answer to «Назад» when the author flew on', async () => {
    let answer: (value: ReturnType<typeof ok<Arrival>>) => void = () => undefined;
    const journey = make(
      stubApi({
        fly: flyOk,
        back: () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    land(journey);
    const back = journey.back();
    await Promise.resolve();
    void journey.flyTo(3);
    answer(ok(arrival(1, null)));
    await back;
    expect(journey.standingAt.value).toBe(3);
  });

  it('drops a «Назад» that waited behind a flight when the author flew on', async () => {
    let finish: () => void = () => undefined;
    const journey = make(
      stubApi({
        fly: (to) =>
          to === 2
            ? new Promise((resolve) => {
                finish = () => {
                  resolve(ok(arrival(2, 1)));
                };
              })
            : flyOk(to),
        back: () => Promise.resolve(ok(arrival(1, null))),
      }),
    );
    journey.enter(sky);
    await journey.flyTo(1);
    const toTwo = journey.flyTo(2);
    const back = journey.back();
    const toThree = journey.flyTo(3);
    await flush();
    finish();
    await Promise.all([toTwo, back, toThree]);
    expect(journey.standingAt.value).toBe(3);
    expect(journey.knowledge.value?.star.id).toBe(3);
  });

  it('knows it is at a star on a narrow screen, where the camera stands farther back', async () => {
    camera.aspect = 0.5;
    const journey = make(stubApi({ fly: flyOk, back: () => Promise.resolve(ok(arrival(1, null))) }));
    journey.enter(sky);
    await journey.flyTo(1);
    await journey.flyTo(2);
    land(journey);
    expect(camera.distance).toBeGreaterThan(STAR_DISTANCE);
    await journey.back();
    expect(journey.standingAt.value).toBe(1);
  });

  it('judges the distance by where the camera is going', async () => {
    const journey = make(
      stubApi({ fly: flyOk, back: () => Promise.resolve(fail('service', 'x', 'nothing-behind')) }),
    );
    journey.enter(sky);
    await journey.flyTo(2);
    // The camera has only just set off from the constellation; «Назад» still means «from the star».
    await journey.back();
    land(journey);
    expect(levelAt(camera.distance)).toBe('constellation');
  });
});
