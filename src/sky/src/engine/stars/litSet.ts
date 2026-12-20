// The stars lit by the star shown (spec F002 1.2, criterion 13b): the set of knowledges the engine draws burning.

import type { KnowledgeId } from '../../game/core/model';

/** No star is lit. */
export const NO_LIT: ReadonlySet<KnowledgeId> = new Set();

/** The two sets hold the same knowledges; walks `a` with one iterator and allocates nothing else. */
export function sameSet(a: ReadonlySet<KnowledgeId>, b: ReadonlySet<KnowledgeId>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

/**
 * The lit set last drawn. `changed` tells whether a set differs in members from it, and always remembers the
 * set it was given, so an equal new set is walked once and the same set afterwards takes the `===` fast path.
 */
export class LitMemory {
  private drawn: ReadonlySet<KnowledgeId> = NO_LIT;

  get remembered(): ReadonlySet<KnowledgeId> {
    return this.drawn;
  }

  changed(lit: ReadonlySet<KnowledgeId>): boolean {
    const differs = !sameSet(lit, this.drawn);
    this.drawn = lit;
    return differs;
  }

  /** Nothing is drawn lit any more. */
  forget(): void {
    this.drawn = NO_LIT;
  }
}
