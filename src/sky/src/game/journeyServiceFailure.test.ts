// BUG-019 (F001, clarification 10): a 5xx answer to a flight or to «Назад» has an unknown outcome, like no
// answer at all; only the notice differs: the service's own text with what is not confirmed.
import { beforeEach, describe, expect, it } from 'vitest';
import { Bench, land, sky } from './journeyTesting';
import { fail } from './result';
import { lostFlight, Service, type Unknown } from './unknownService';

let bench: Bench;

beforeEach(() => {
  bench = new Bench();
});

const withDetail: Unknown = () =>
  fail('service', 'Сервис упал при записи', null, 500, 'Сервис упал при записи');
const noDetail: Unknown = () => fail('service', 'generic text', null, 500);

/** The author flew 1, 3, 4 (all written) and pressed «Назад» at 4, whose answer is `lost`. */
async function lostBack(lost: Unknown, lands: boolean): Promise<Service> {
  const service = new Service(bench);
  service.journey.enter(sky);
  await service.journey.flyTo(1);
  await service.journey.flyTo(3);
  await service.journey.flyTo(4);
  land(service.journey);
  service.backLost = lost;
  service.backLands = lands;
  await service.journey.back();
  service.backLost = null;
  service.backLands = true;
  return service;
}

describe('a 5xx answer to a flight', () => {
  it('carries the service text with the flight not confirmed, and the flight stays on screen', async () => {
    const service = await lostFlight(bench, true, withDetail);
    expect(service.journey.notice.value).toEqual({
      kind: 'flight-unconfirmed',
      detail: 'Сервис упал при записи',
    });
    expect(service.journey.standingAt.value).toBe(2);
  });

  it('with no text is told as no answer at all', async () => {
    const service = await lostFlight(bench, true, noDetail);
    expect(service.journey.notice.value).toBe('flight-not-written');
  });

  it('is reconciled with the trail before the next write', async () => {
    const service = await lostFlight(bench, false, withDetail);
    const reads = service.reads;
    await service.journey.flyTo(4);
    expect(service.reads).toBeGreaterThan(reads);
    expect(service.trail).toEqual([1, 3, 4]);
  });

  it('is reconciled before «Назад», which is not sent when the flight was not written', async () => {
    const service = await lostFlight(bench, false, withDetail);
    await service.journey.back();
    expect(service.backs).toBe(0);
    expect(service.reads).toBeGreaterThan(0);
    expect(service.journey.standingAt.value).toBe(3);
  });
});

describe.each([true, false])('a 5xx answer to «Назад» (written: %s)', (lands) => {
  it('carries the service text with «Назад» not confirmed', async () => {
    const service = await lostBack(withDetail, lands);
    expect(service.journey.notice.value).toEqual({
      kind: 'back-unconfirmed',
      detail: 'Сервис упал при записи',
    });
  });

  it('with no text is told as no answer at all', async () => {
    const service = await lostBack(noDetail, lands);
    expect(service.journey.notice.value).toBe('back-failed');
  });

  it('leaves the camera and the trail exactly where no answer leaves them', async () => {
    const service = await lostBack(withDetail, lands);
    const silent = await lostBack(() => fail('offline', 'no connection'), lands);
    expect(service.journey.standingAt.value).toBe(silent.journey.standingAt.value);
    expect(service.journey.cameFrom.value).toBe(silent.journey.cameFrom.value);
    expect(service.trail).toEqual(silent.trail);
  });

  it('then puts the traveller at the previous star on the next «Назад», as with no answer', async () => {
    const service = await lostBack(withDetail, lands);
    await service.journey.back();
    expect(service.journey.standingAt.value).toBe(3);
  });

  it('is reconciled with the trail before the next write', async () => {
    const service = await lostBack(withDetail, lands);
    const reads = service.reads;
    await service.journey.flyTo(2);
    expect(service.reads).toBeGreaterThan(reads);
  });
});
