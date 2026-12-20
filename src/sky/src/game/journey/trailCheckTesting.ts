// Shared ground for the tests of the trail check. Only tests import this module.

import { CameraRig } from '../camera/camera';
import type { Before, Drawn } from './flightMemory';
import { Framing } from '../camera/framing';
import { arrival } from './journeyTesting';
import type { Arrival, KnowledgeId, SkySnapshot, StarInfo } from '../core/model';
import { Moves } from './moves';
import { fail, ok, type Result } from '../core/result';
import { TrailCheck } from './trailCheck';
import { skyOrbit } from '../camera/views';

export const began = (at: KnowledgeId | null): Before => ({
  at,
  came: null,
  spark: null,
  view: new Framing(new CameraRig(skyOrbit([]))).remember(),
  by: 0,
});

export const lost = (): Promise<Result<Arrival>> => Promise.resolve(fail('offline', 'no connection'));
export const written = (): Promise<Result<Arrival>> => Promise.resolve(ok(arrival(2, 1)));
export const drew: Drawn = { created: false, threaded: true };

interface Rig {
  readonly check: TrailCheck;
  readonly moves: Moves;
  /** The stars the check drew dim, kindled, in order. */
  readonly unvisited: KnowledgeId[];
  readonly kindled: KnowledgeId[];
}

interface Saved {
  /** The stars the saved sky lists; `'unreadable'` — it cannot be read. */
  readonly stars?: readonly StarInfo[] | 'unreadable';
  /** The saved sky is not read until this is done. */
  readonly wait?: Promise<void>;
}

/** A check over a trail that stands at `at`; `'unreadable'` — the trail cannot be read. */
export const checkAt = (at: KnowledgeId | null | 'unreadable', saved: Saved = {}): Rig => {
  const moves = new Moves();
  const unvisited: KnowledgeId[] = [];
  const kindled: KnowledgeId[] = [];
  const trail = (): Promise<Result<{ standingAt: KnowledgeId | null; cameFrom: KnowledgeId | null }>> =>
    Promise.resolve(
      at === 'unreadable' ? fail('offline', 'no connection') : ok({ standingAt: at, cameFrom: null }),
    );
  const sky = async (): Promise<Result<SkySnapshot>> => {
    await saved.wait;
    const stars = saved.stars ?? 'unreadable';
    if (stars === 'unreadable') return fail('offline', 'no connection');
    return ok({ constellations: [], stars: [...stars], standingAt: null });
  };
  const store = {
    unvisit: (id: KnowledgeId) => void unvisited.push(id),
    answered: () => undefined,
    kindle: (id: KnowledgeId) => void kindled.push(id),
  };
  return { check: new TrailCheck({ trail, sky }, moves, store), moves, unvisited, kindled };
};
