// The assembly of the route the author walks and of the choice of a way by a touch (spec F001 1.4, tasks T71,
// T72). Like main.ts, it knows every layer and holds no logic: the rules are in `game/routeChoice.ts`,
// `game/routeSteps.ts` and `game/wayAim.ts`.

import { sessionRouteChoice } from './api/routeChoice';
import type { Projector } from './game/labels';
import type { Journey } from './game/journey';
import { RouteChoice } from './game/routeChoice';
import type { StarStore } from './game/stars';
import { WayAim } from './game/wayAim';
import { wayProjector } from './game/wayProjector';

/**
 * The one route choice of the page, kept in the tab's session storage so that a reload goes on along it. The
 * button and the labels read it; the journey's flights along a step of a route move it. `dry`: a trial page
 * keeps its own record, and its questions are not forgotten before the trial answer is laid.
 */
export function makeRouteChoice(dry: boolean): RouteChoice {
  const storage = (() => {
    try {
      return window.sessionStorage;
    } catch {
      return null; // a browser that gives no storage: the route is remembered until the page ends
    }
  })();
  return new RouteChoice(storage === null ? undefined : sessionRouteChoice(storage, dry), dry);
}

/**
 * The choice of a way by a touch, over the engine's projection. `projector` gives the engine once it exists. The
 * touch scheme goes live with the «Лететь» panel (T77), which calls `at`; until then no touch asks it.
 */
export function makeAim(journey: Journey, stars: StarStore, projector: () => Projector | null): WayAim {
  return new WayAim(wayProjector(journey, stars, projector));
}
