// The assembly of the route the author walks and of the naming of a way by a finger's tap on its thread (spec
// F001 1.4.2, tasks T71, T72, T81). Like main.ts, it knows every layer and holds no logic: the rules are in `game/routeChoice.ts`,
// `game/routeSteps.ts` and `game/wayAim.ts`.

import { sessionRouteChoice } from '../api/routeChoice';
import type { Projector } from '../game/labels/labels';
import { RouteChoice } from '../game/sky/routeChoice';
import type { StarStore } from '../game/sky/stars';
import { WayAim } from '../game/input/wayAim';
import { wayProjector, type WaySky } from '../game/input/wayProjector';

/**
 * The one route choice of the page, kept in the tab's session storage so that a reload goes on along it. The
 * button and the labels read it; the journey's flights along a step of a route move it. `dry`: a trial page
 * keeps its own record, apart from the real page's.
 */
export function makeRouteChoice(dry: boolean): RouteChoice {
  const storage = (() => {
    try {
      return window.sessionStorage;
    } catch {
      return null; // a browser that gives no storage: the route is remembered until the page ends
    }
  })();
  return new RouteChoice(storage === null ? undefined : sessionRouteChoice(storage, dry));
}

/**
 * The naming of a way by a finger's tap on its thread, over the engine's projection. `projector` gives the
 * engine once it exists; the game's controls ask it for a tap that has no star under it. `sky` is the journey, or,
 * with the links show on, the journey's level and the focus's star and ways (`showFocus`).
 */
export function makeAim(sky: WaySky, stars: StarStore, projector: () => Projector | null): WayAim {
  return new WayAim(wayProjector(sky, stars, projector));
}
