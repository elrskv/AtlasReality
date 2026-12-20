// What the sky knows of the links the AI proposed (spec F002 1.2, clarification 23): no card, and the ways
// carry a claim (the ways of the rule carry none). Pure.

import type { KnowledgeView, Way } from '../core/model';

/** The ways of `view` are links the AI proposed: it has no card, and some way carries a claim. */
export function proposedByAi(view: KnowledgeView): boolean {
  return view.card === null && view.ways.some((way) => way.claim !== null);
}

/** What a way of `view` is marked with: «создано ИИ», and «✓» when its target is in the registry or the author's. */
export interface WayMark {
  readonly aiMade: boolean;
  readonly confirmed: boolean;
}

export function wayMark(view: KnowledgeView, way: Way): WayMark {
  const aiMade = view.card === null && way.claim !== null;
  return { aiMade, confirmed: aiMade && way.confirmed };
}
