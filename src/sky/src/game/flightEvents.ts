// The flights the service confirmed, told to whoever listens (the route the author walks, `routeSteps.ts`).
// A flight is on the screen at once and may still be refused; only a confirmed one is told here, and only
// flights: a step back, a refusal that stands the author where he was, or a start of the sky are no flights.

import type { KnowledgeId } from './model';

/** A flight the service wrote: from the star the author left to the knowledge it landed on. */
export interface Flown {
  readonly from: KnowledgeId;
  readonly to: KnowledgeId;
}

export class FlightEvents {
  private readonly listeners = new Set<(flown: Flown) => void>();

  /** Call `listener` for every confirmed flight until the returned function is called. */
  listen(listener: (flown: Flown) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Tell the listeners of a confirmed flight; one that has no star to leave from is no flight along a step. */
  report(from: KnowledgeId | null, to: KnowledgeId): void {
    if (from === null) return;
    for (const listener of [...this.listeners]) listener({ from, to });
  }
}
