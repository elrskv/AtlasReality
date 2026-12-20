import { beforeEach, describe, expect, it } from 'vitest';
import { Bench, flush, land, sky } from './journeyTesting';
import { starInfo } from '../core/testing';
import { offline, Service } from './unknownServiceFakes';

let bench: Bench;

beforeEach(() => {
  bench = new Bench();
});

/** The author flew 1 and 3 (written), then to `to`, which the service did not write and did not answer. */
async function lostWay(to: number, known?: ReturnType<typeof starInfo>): Promise<Service> {
  const service = new Service(bench);
  service.lostTo = to;
  service.journey.enter(sky);
  await service.journey.flyTo(1);
  await service.journey.flyTo(3);
  await service.journey.flyTo(to, known);
  land(service.journey);
  return service;
}

const threadTo = (to: number): boolean => bench.stars.threads().some((t) => t.to === to);

describe('«Назад» held after a flight to a way star that is in no route', () => {
  it('draws the star dim and takes its thread off: the saved sky does not list it', async () => {
    const service = await lostWay(4);
    expect(bench.stars.get(4)?.visited).toBe(true);
    expect(threadTo(4)).toBe(true);
    await service.journey.back();
    expect(service.journey.notice.value).toBe('flight-unwritten');
    expect(service.journey.standingAt.value).toBe(3);
    expect(bench.stars.get(4)?.visited).toBe(false);
    expect(threadTo(4)).toBe(false);
  });

  it('takes a star made up for the flight off the trail', async () => {
    const service = await lostWay(7, starInfo(7));
    expect(bench.stars.shows('trail', 7)).toBe(true);
    await service.journey.back();
    expect(service.journey.standingAt.value).toBe(3);
    expect(bench.stars.shows('trail', 7)).toBe(false);
    expect(threadTo(7)).toBe(false);
  });
});

describe('«Назад» pressed while the saved sky is read', () => {
  it('does not pull the author back when a flight was made meanwhile', async () => {
    const service = await lostWay(2);
    let release = (): void => undefined;
    service.heldSky = new Promise<void>((resolve) => (release = resolve));
    const back = service.journey.back();
    await flush();
    const flight = service.journey.flyTo(4);
    release();
    await back;
    await flight;
    expect(service.journey.standingAt.value).toBe(4);
    expect(service.trail).toEqual([1, 3, 4]);
    expect(service.journey.notice.value).toBeNull();
  });
});

describe('«Назад» lost when nothing was known of what is behind', () => {
  it('does not pop a second stop when the first was written', async () => {
    const service = new Service(bench);
    service.trail.push(1, 3, 4);
    // The trail could not be read on entry: where the author came from is not known.
    service.unreadable = true;
    service.journey.enter({ ...sky, standingAt: 4 });
    await flush();
    service.unreadable = false;
    expect(service.journey.cameFrom.value).toBeNull();
    service.backLost = offline;
    await service.journey.back();
    service.backLost = null;
    await service.journey.back();
    expect(service.backs).toBe(1);
    expect(service.trail).toEqual([1, 3]);
    expect(service.journey.standingAt.value).toBe(3);
  });
});

describe('a flight lost behind a «Назад» that was queued before it', () => {
  it('is held with the notice of a flight not written: the stop before is where the service stood', async () => {
    const service = new Service(bench);
    service.journey.enter(sky);
    await service.journey.flyTo(1);
    await service.journey.flyTo(3);
    land(service.journey);
    // «Назад» is pressed at 3 and the flight to 2 straight after: the service has them in that order.
    void service.journey.back();
    await service.journey.flyTo(2);
    land(service.journey);
    expect(service.trail).toEqual([1]);
    await service.journey.back();
    expect(service.journey.notice.value).toBe('flight-unwritten');
    expect(service.journey.standingAt.value).toBe(1);
  });
});

describe('a flight not sent because the service already stands at its star', () => {
  it('does not take the trail for the screen when a later move was made', async () => {
    const service = new Service(bench);
    service.lostTo = 2;
    service.journey.enter(sky);
    await service.journey.flyTo(1);
    await service.journey.flyTo(3);
    await service.journey.flyTo(2);
    land(service.journey);
    await service.journey.back();
    // The write lands late, from another stop than the screen knows.
    service.trail.splice(0, service.trail.length, 1, 5, 2);
    let release = (): void => undefined;
    service.heldBack = new Promise<void>((resolve) => (release = resolve));
    const flight = service.journey.flyTo(2);
    void service.journey.back();
    await flight;
    expect(service.journey.cameFrom.value).toBe(3);
    release();
    await flush();
  });
});
