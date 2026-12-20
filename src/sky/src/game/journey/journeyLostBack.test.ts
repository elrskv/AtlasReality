import { beforeEach, describe, expect, it } from 'vitest';
import { Bench, land, sky } from './journeyTesting';
import { fail } from '../core/result';
import { failed, offline, Service, type Unknown } from './unknownServiceFakes';

let bench: Bench;

beforeEach(() => {
  bench = new Bench();
});

const refused: Unknown = () => fail('service', 'нет', 'not-found', 404);

/** The author flew 1, 3, 4 (all written) and pressed «Назад» at 4; the answer was lost or refused. */
async function backAt4(lost: Unknown, lands: boolean): Promise<Service> {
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

describe.each([
  ['offline', offline],
  ['5xx', failed],
])('a «Назад» with no word from the service (%s)', (_name, lost) => {
  it('goes to the previous star at once, and tells it is not confirmed', async () => {
    const service = await backAt4(lost, true);
    expect(service.journey.standingAt.value).toBe(3);
    expect(service.journey.notice.value).not.toBeNull();
  });

  it('that was written: the next «Назад» goes on from the previous star, one stop back', async () => {
    const service = await backAt4(lost, true);
    await service.journey.back();
    expect(service.backs).toBe(2);
    expect(service.trail).toEqual([1]);
    expect(service.journey.standingAt.value).toBe(1);
  });

  it('that was not written: the next «Назад» stands where the service is, and sends nothing', async () => {
    const service = await backAt4(lost, false);
    expect(service.journey.standingAt.value).toBe(3);
    await service.journey.back();
    expect(service.backs).toBe(1);
    expect(service.trail).toEqual([1, 3, 4]);
    expect(service.journey.standingAt.value).toBe(4);
  });
});

describe('a «Назад» the service refuses (4xx)', () => {
  it('stays where it is, and tells that the atlas did not take it', async () => {
    const service = await backAt4(refused, false);
    expect(service.journey.standingAt.value).toBe(4);
    expect(service.journey.notice.value).toBe('back-refused');
  });
});
