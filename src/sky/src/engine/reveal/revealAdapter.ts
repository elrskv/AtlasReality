// The game's port to the sky's reveal (`game/revealEngine.ts`) over the engine's `SkyReveal` (F001 1.4, T74): the
// fog drawn or not (`fogShown(bool)` is `showFog(source)` of the game's own fog, or `hideFog()`), the moments the
// stars and threads come out in seconds from now, and the early end. The engine may not exist yet (the page is
// starting): then nothing is drawn.

import type { FogSource } from './answerFogMesh';
import type { RevealEngine } from '../../game/reveal/revealEngine';
import type { SkyReveal } from './skyReveal';

/** What the adapter uses of the engine's reveal. */
export type RevealSurface = Pick<SkyReveal, 'showFog' | 'hideFog' | 'schedule' | 'clear'>;

/** A held thread's moment: far ahead, so that it is not out before the reveal lays its own moments. */
const HELD_SECONDS = 1e5;

export function engineReveal(reveal: () => RevealSurface | null, fog: FogSource): RevealEngine {
  return {
    fogShown: (shown) => {
      const surface = reveal();
      if (surface === null) return;
      if (shown) surface.showFog(fog);
      else surface.hideFog();
    },
    // The game speaks in seconds from now, as the sky's `schedule` does: nothing is converted by a clock.
    emerge: ({ stars, edges }) => {
      reveal()?.schedule({
        stars: stars.map((star) => ({ id: star.id, after: star.at })),
        threads: edges.map((edge) => ({ from: edge.from, to: edge.to, after: edge.at })),
      });
    },
    // Not out yet: the moment is so far ahead that the thread stays out of sight until `emerge` or `finish`.
    hold: (threads) => {
      reveal()?.schedule({
        stars: [],
        threads: threads.map(([from, to]) => ({ from, to, after: HELD_SECONDS })),
      });
    },
    finish: () => {
      reveal()?.clear();
    },
  };
}
