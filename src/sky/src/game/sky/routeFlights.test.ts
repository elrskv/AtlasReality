import { afterEach, describe, expect, it } from 'vitest';
import { flush, land } from '../journey/journeyTesting';
import { flyAll, memoryStore, namedRoute, open, route, stopPages } from './routeStepsTesting';

afterEach(stopPages);

describe('which flights are flights along a step (BUG-018)', () => {
  it('with nothing remembered, a flight along a shared step goes on with the route that goes on', async () => {
    const p = open(memoryStore(), 1, { constellations: [route(1, [1, 2, 3]), route(2, [1, 2])] });
    await flyAll(p.journey, 2);
    expect(p.choice.current).toEqual({ questionId: 1, step: 1 });
    expect(p.journey.nextStep.value).toBe(3);
    expect(namedRoute(p)).toEqual([1, 3]);
  });

  it('a flight the service refuses leaves the choice as it was', async () => {
    const p = open(memoryStore(), 1, {
      constellations: [route(1, [1, 2, 3]), route(2, [1, 5])],
      refused: [5],
    });
    p.choice.choose(1, 0);
    await flyAll(p.journey, 5);
    expect(p.journey.notice.value).toBe('flight-refused');
    expect(p.journey.standingAt.value).toBe(1);
    expect(p.choice.current).toEqual({ questionId: 1, step: 0 });
    expect(p.journey.nextStep.value).toBe(2);
  });

  it('a flight is chosen by the knowledge the service landed on, when it names another', async () => {
    const p = open(memoryStore(), 1, {
      constellations: [route(1, [1, 3]), route(2, [1, 2])],
      renamed: new Map([[2, 3]]),
    });
    await flyAll(p.journey, 2);
    expect(p.journey.standingAt.value).toBe(3);
    expect(p.choice.current).toEqual({ questionId: 1, step: 1 });
  });

  it('«Назад» is no flight: on a reversed route it does not choose the route that runs the other way', async () => {
    const p = open(memoryStore(), 1, { constellations: [route(1, [1, 2, 3]), route(2, [2, 1, 5])] });
    await flyAll(p.journey, 2);
    expect(p.choice.current).toEqual({ questionId: 1, step: 1 });
    land(p.journey);
    await p.journey.back();
    await flush();
    expect(p.journey.standingAt.value).toBe(1);
    expect(p.choice.current).toEqual({ questionId: 1, step: 1 });
    expect(p.journey.nextStep.value).toBe(2);
  });
});
