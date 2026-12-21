// The journey as the windows see it, with its actions behind the reveal's gate (spec F001 1.4, clarification
// 27): while the answer reveals itself a button, focused or pressed, does nothing — only a skip acts, and that
// is the gesture's (`game/inputGate.ts`). Reading stays free. Like main.ts, an assembly with no rules of its own.

import type { ShowSide } from '../game/card/showWiring';
import type { Journey } from '../game/journey/journey';
import type { RevealGate } from '../game/reveal/revealGate';
import type { SkyJourney } from '../ui/core/skyJourney';

/**
 * `journey` for the windows, its actions absorbed while `gate` says a button does nothing. With a `side`, the
 * ways are the focus's, «Назад» ends a show going on instead of stepping back, and the ways are not paged then.
 */
export function gatedJourney(journey: Journey, gate: Pick<RevealGate, 'input'>, side?: ShowSide): SkyJourney {
  const free = (): boolean => gate.input('button') === 'pass';
  const showing = (): boolean => side?.show.active === true;
  return {
    standingAt: journey.standingAt,
    standingName: journey.standingName,
    standingArea: journey.standingArea,
    knowledge: journey.knowledge,
    ways: side?.ways ?? journey.ways,
    nextStep: journey.nextStep,
    mode: journey.mode,
    back: async () => {
      if (!free()) return;
      if (showing()) side?.show.end('escape');
      else await journey.back();
    },
    flyTo: async (id, known, timing) => (free() ? journey.flyTo(id, known, timing) : 'refused'),
    flyFromCard: (to) => {
      if (free()) journey.flyFromCard(to);
    },
    openCard: (id) => {
      if (free()) journey.openCard(id);
    },
    closeCard: () => {
      journey.closeCard();
    },
    setMode: (mode) => {
      if (free()) journey.setMode(mode);
    },
    moreWays: () => {
      if (free() && !showing()) journey.moreWays();
    },
  };
}
