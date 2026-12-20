// What a finger does on the sky (spec F001 1.4.2, clarification 28; §175): one tap names a star or a way, one tap
// on the current star once the flight is over opens its card, a double tap flies. The mouse and the pen are the
// journey's own `tap`.

import type { ReadonlySignal } from '@preact/signals-core';
import type { KnowledgeId } from '../core/model';

/** What a finger reads and does of the journey. */
export interface FingerJourney {
  readonly standingAt: ReadonlySignal<KnowledgeId | null>;
  readonly flying: boolean;
  hover(id: KnowledgeId | null): void;
  openCard(id: KnowledgeId | null): void;
  flyTo(id: KnowledgeId): Promise<unknown>;
}

/** A finger's tap on `id` opens the card: it is on the current star and the flight is over. */
export function fingerOpensCard(journey: FingerJourney, id: KnowledgeId | null): boolean {
  return id !== null && id === journey.standingAt.peek() && !journey.flying;
}

/** A finger's tap on `id` (`null` — on empty sky): it names; on the current star at rest it opens the card. */
export function fingerTap(journey: FingerJourney, id: KnowledgeId | null): void {
  if (fingerOpensCard(journey, id)) journey.openCard(id);
  else journey.hover(id);
}

/** A finger's double tap on `id`: a flight; on the current star — its card, as one tap there. `false` — on nothing. */
export function fingerFly(journey: FingerJourney, id: KnowledgeId | null): boolean {
  if (id === null) return false;
  if (id === journey.standingAt.peek()) fingerTap(journey, id);
  else void journey.flyTo(id);
  return true;
}
