// The journey as the windows see it, with its actions behind the reveal's gate (spec F001 1.4, clarification
// 27): while the answer reveals itself a button, focused or pressed, does nothing — only a skip acts, and that
// is the gesture's (`game/inputGate.ts`). Reading stays free. Like main.ts, an assembly with no rules of its own.

import type { Journey } from '../game/journey/journey';
import type { RevealGate } from '../game/reveal/revealGate';
import type { SkyJourney } from '../ui/core/skyJourney';

/** `journey` for the windows, its actions absorbed while `gate` says a button does nothing. */
export function gatedJourney(journey: Journey, gate: Pick<RevealGate, 'input'>): SkyJourney {
  const free = (): boolean => gate.input('button') === 'pass';
  return {
    standingAt: journey.standingAt,
    standingName: journey.standingName,
    standingArea: journey.standingArea,
    knowledge: journey.knowledge,
    ways: journey.ways,
    nextStep: journey.nextStep,
    mode: journey.mode,
    back: async () => {
      if (free()) await journey.back();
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
      if (free()) journey.moreWays();
    },
  };
}
