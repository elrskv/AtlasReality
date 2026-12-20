// A service that keeps the trail as a list, for the tests of flights and «Назад» whose outcome is unknown.
// Only tests import this module.

import type { Journey } from './journey';
import { arrival, land, sky, type Bench } from './journeyTesting';
import type { Arrival, KnowledgeId, SkySnapshot } from '../core/model';
import { fail, ok, type Result } from '../core/result';
import { knowledgeView, starInfo, stubApi } from '../core/testing';

/** A flight whose outcome is unknown: no answer, or the service failed. */
export type Unknown = () => Result<Arrival>;
export const offline: Unknown = () => fail('offline', 'no connection');
export const failed: Unknown = () => fail('service', 'failure', 'boom', 500);

/**
 * The trail as the service has it. A flight to `lostTo` has an unknown outcome: it is written or not by
 * `lands`, and the answer is lost. `trail` can be changed by a test (a late write, another session). The
 * saved sky lists, as the service does, only the stars of the routes and those visited.
 */
export class Service {
  readonly trail: KnowledgeId[] = [];
  lands = false;
  unreadable = false;
  backs = 0;
  flights: KnowledgeId[] = [];
  reads = 0;
  lost: Unknown = offline;
  lostTo: KnowledgeId = 2;
  /** A «Назад» whose answer is lost (`backLost`) is written or not by `backLands`. */
  backLost: Unknown | null = null;
  backLands = true;
  /** Calls held until the test lets them go. */
  heldSky: Promise<void> | null = null;
  heldBack: Promise<void> | null = null;
  readonly heldKnowledge = new Map<KnowledgeId, Promise<void>>();

  readonly journey: Journey;

  constructor(bench: Bench) {
    this.journey = bench.make(
      stubApi({
        sky: async () => {
          await this.heldSky;
          return ok(this.saved());
        },
        fly: (to) => {
          this.flights.push(to);
          if (to === this.lostTo) {
            if (this.lands) this.trail.push(to);
            return Promise.resolve(this.lost());
          }
          this.trail.push(to);
          return Promise.resolve(ok(arrival(to, this.trail.at(-2) ?? null)));
        },
        back: async () => {
          await this.heldBack;
          this.backs += 1;
          if (this.backLands) this.trail.pop();
          if (this.backLost !== null) return this.backLost();
          return ok(arrival(this.trail.at(-1) ?? 0, this.trail.at(-2) ?? null));
        },
        knowledge: async (id) => {
          await this.heldKnowledge.get(id);
          return ok(knowledgeView(id));
        },
        trail: () => {
          this.reads += 1;
          return Promise.resolve(
            this.unreadable
              ? fail('offline', 'no connection')
              : ok({ standingAt: this.trail.at(-1) ?? null, cameFrom: this.trail.at(-2) ?? null }),
          );
        },
      }),
    );
  }

  private saved(): SkySnapshot {
    const route = sky.constellations.flatMap((c) => c.steps);
    const listed = sky.stars.filter((s) => route.includes(s.id) || this.trail.includes(s.id));
    return {
      ...sky,
      stars: listed.map((s) => starInfo(s.id, s.generality, this.trail.includes(s.id))),
    };
  }
}

/** The author stands at star 1 (written), then 3 (written), then flies to 2, whose outcome is unknown. */
export async function lostFlight(bench: Bench, lands: boolean, lost: Unknown = offline): Promise<Service> {
  const service = new Service(bench);
  service.lands = lands;
  service.lost = lost;
  service.journey.enter(sky);
  await service.journey.flyTo(1);
  await service.journey.flyTo(3);
  await service.journey.flyTo(2);
  land(service.journey);
  return service;
}
