import { beforeEach, describe, expect, it } from 'vitest';
import type { Journey } from './journey';
import { arrival, Bench, flush, land, sky } from './journeyTesting';
import type { Arrival, KnowledgeId } from './model';
import { fail, ok, type Result } from './result';
import { knowledgeView, stubApi } from './testing';

let bench: Bench;

beforeEach(() => {
  bench = new Bench();
});

/** A flight whose outcome is unknown: no answer, or the service failed. */
type Unknown = () => Result<Arrival>;
const offline: Unknown = () => fail('offline', 'нет связи');
const failed: Unknown = () => fail('service', 'сбой', 'boom', 500);

/**
 * A service that keeps the trail as a list. A flight to `2` has an unknown outcome: it is written or not
 * by `lands`, and the answer is lost. `trail` can be changed by a test (a late write, another session).
 */
class Service {
  readonly trail: KnowledgeId[] = [];
  lands = false;
  unreadable = false;
  backs = 0;
  flights: KnowledgeId[] = [];
  reads = 0;
  lost: Unknown = offline;

  readonly journey: Journey = bench.make(
    stubApi({
      fly: (to) => {
        this.flights.push(to);
        if (to === 2) {
          if (this.lands) this.trail.push(to);
          return Promise.resolve(this.lost());
        }
        this.trail.push(to);
        return Promise.resolve(ok(arrival(to, this.trail.at(-2) ?? null)));
      },
      back: () => {
        this.backs += 1;
        this.trail.pop();
        return Promise.resolve(ok(arrival(this.trail.at(-1) ?? 0, this.trail.at(-2) ?? null)));
      },
      knowledge: (id) => Promise.resolve(ok(knowledgeView(id))),
      trail: () => {
        this.reads += 1;
        return Promise.resolve(
          this.unreadable
            ? fail('offline', 'нет связи')
            : ok({ standingAt: this.trail.at(-1) ?? null, cameFrom: this.trail.at(-2) ?? null }),
        );
      },
    }),
  );
}

/** The author stands at star 1 (written), then flies to 2, whose outcome is unknown. */
async function lostFlight(lands: boolean, lost: Unknown = offline): Promise<Service> {
  const service = new Service();
  service.lands = lands;
  service.lost = lost;
  service.journey.enter(sky);
  await service.journey.flyTo(1);
  await service.journey.flyTo(3);
  await service.journey.flyTo(2);
  land(service.journey);
  return service;
}

describe('«Назад» after a flight of unknown outcome that was written', () => {
  it('is sent once when pressed after the error: the traveller goes back to the previous stop', async () => {
    const service = await lostFlight(true);
    expect(service.journey.notice.value).toBe('flight-not-written');
    await service.journey.back();
    expect(service.backs).toBe(1);
    expect(service.trail).toEqual([1, 3]);
    expect(service.journey.standingAt.value).toBe(3);
    expect(service.journey.cameFrom.value).toBe(1);
  });

  it('is sent once when it was queued before the error came', async () => {
    const service = new Service();
    service.lands = true;
    service.journey.enter(sky);
    await service.journey.flyTo(1);
    await service.journey.flyTo(3);
    void service.journey.flyTo(2);
    land(service.journey);
    void service.journey.back();
    await flush();
    expect(service.backs).toBe(1);
    expect(service.journey.standingAt.value).toBe(3);
    expect(service.journey.cameFrom.value).toBe(1);
  });

  it('is sent after a 5xx too: only a refusal is final', async () => {
    const service = await lostFlight(true, failed);
    await service.journey.back();
    expect(service.backs).toBe(1);
    expect(service.journey.standingAt.value).toBe(3);
  });
});

describe('«Назад» after a flight of unknown outcome that was not written', () => {
  it('is not sent when pressed after the error: the traveller is at the previous stop, told so', async () => {
    const service = await lostFlight(false);
    await service.journey.back();
    expect(service.backs).toBe(0);
    expect(service.trail).toEqual([1, 3]);
    expect(service.journey.standingAt.value).toBe(3);
    expect(service.journey.cameFrom.value).toBe(1);
    expect(service.journey.notice.value).toBe('flight-not-written');
  });

  it('is not sent when it was queued before the error came', async () => {
    const service = new Service();
    service.journey.enter(sky);
    await service.journey.flyTo(1);
    await service.journey.flyTo(3);
    void service.journey.flyTo(2);
    land(service.journey);
    void service.journey.back();
    await flush();
    expect(service.backs).toBe(0);
    expect(service.journey.standingAt.value).toBe(3);
    expect(service.journey.notice.value).toBe('flight-not-written');
  });

  it('is not sent after a 5xx either', async () => {
    const service = await lostFlight(false, failed);
    await service.journey.back();
    expect(service.backs).toBe(0);
    expect(service.journey.standingAt.value).toBe(3);
  });

  it('finds the flight written when it lands late: the traveller stands where the service is', async () => {
    const service = await lostFlight(false);
    await service.journey.back();
    // The service finishes writing the flight after the trail was read.
    service.trail.push(2);
    land(service.journey);
    await service.journey.back();
    expect(service.backs).toBe(0);
    expect(service.journey.standingAt.value).toBe(2);
    expect(service.journey.cameFrom.value).toBe(3);
    // Now the flight is confirmed: the next «Назад» is sent.
    land(service.journey);
    await service.journey.back();
    expect(service.backs).toBe(1);
    expect(service.journey.standingAt.value).toBe(3);
  });
});

describe('«Назад» when the trail does not settle the flight', () => {
  it('is not sent when the trail stands at a third star: the traveller stands where the service is', async () => {
    const service = await lostFlight(false);
    service.trail.splice(0, service.trail.length, 1, 4);
    await service.journey.back();
    expect(service.backs).toBe(0);
    expect(service.journey.standingAt.value).toBe(4);
    expect(service.journey.cameFrom.value).toBe(1);
    expect(service.journey.notice.value).toBe('back-failed');
  });

  it('is not sent when the trail could not be read: the traveller stays, told of the failure', async () => {
    const service = await lostFlight(true);
    service.unreadable = true;
    await service.journey.back();
    expect(service.backs).toBe(0);
    expect(service.journey.standingAt.value).toBe(2);
    expect(service.journey.notice.value).toBe('back-failed');
  });
});

describe('a flight after one of unknown outcome', () => {
  it('reads the trail before it is written, and stands where the answer says', async () => {
    const service = await lostFlight(false);
    const reads = service.reads;
    await service.journey.flyTo(4);
    expect(service.reads).toBe(reads + 1);
    expect(service.flights).toEqual([1, 3, 2, 4]);
    expect(service.journey.standingAt.value).toBe(4);
    expect(service.journey.cameFrom.value).toBe(3);
  });

  it('is not sent when the trail already stands at its star (the earlier write landed late)', async () => {
    const service = await lostFlight(false);
    await service.journey.back();
    expect(service.journey.standingAt.value).toBe(3);
    service.trail.push(2);
    await service.journey.flyTo(2);
    expect(service.flights).toEqual([1, 3, 2]);
    expect(service.journey.standingAt.value).toBe(2);
    expect(service.journey.cameFrom.value).toBe(3);
  });

  it('asks nothing of the trail when the earlier flight was written', async () => {
    const service = new Service();
    service.journey.enter(sky);
    await service.journey.flyTo(1);
    const reads = service.reads;
    await service.journey.flyTo(3);
    expect(service.reads).toBe(reads);
  });
});

describe('a flight to the star where the author stands', () => {
  it('is not sent, also after a flight whose answer was lost', async () => {
    const service = await lostFlight(true);
    const flights = [...service.flights];
    await service.journey.flyTo(2);
    expect(service.flights).toEqual(flights);
    expect(service.journey.standingAt.value).toBe(2);
  });
});
