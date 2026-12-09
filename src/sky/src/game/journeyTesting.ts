// Shared ground for the journey's tests. Only tests import this module.

import { CameraRig } from './camera';
import { Journey } from './journey';
import type { Arrival, KnowledgeId, SkySnapshot } from './model';
import type { AtlasApi } from './ports';
import { ok, type Result } from './result';
import { FLIGHT_SECONDS } from './spark';
import { StarStore } from './stars';
import { knowledgeView, starInfo, stubApi, way } from './testing';
import { skyOrbit } from './views';

export const sky: SkySnapshot = {
  constellations: [{ questionId: 1, question: 'q', steps: [1, 2, 3] }],
  stars: [starInfo(1), starInfo(2), starInfo(3), starInfo(4)],
  standingAt: null,
};

export const arrival = (
  at: KnowledgeId,
  cameFrom: KnowledgeId | null,
  ways = [way(10, 'cause'), way(11)],
): Arrival => ({
  trail: { standingAt: at, cameFrom },
  knowledge: knowledgeView(at, ways),
  firstVisit: true,
});

/** A journey over a fresh store and camera, counting the buzzes. */
export class Bench {
  readonly stars = new StarStore();
  readonly camera = new CameraRig(skyOrbit([]));
  buzzes = 0;

  make(api: AtlasApi): Journey {
    return new Journey(api, this.stars, this.camera, {
      arrive: () => {
        this.buzzes += 1;
      },
    });
  }
}

/** Run the frames until every flight has landed. */
export const land = (journey: Journey): void => {
  for (let t = 0; t <= FLIGHT_SECONDS + 3; t += 1 / 30) journey.update(1 / 30);
};

/** Let pending promise chains settle (the game has no timers to wait on). */
export const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

export const flyOk = (to: KnowledgeId): Promise<Result<Arrival>> => Promise.resolve(ok(arrival(to, null)));
export const flyingApi = stubApi({ fly: flyOk });
