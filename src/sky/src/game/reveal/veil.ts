// Which stars the veil hides while the fog of an answer parts (spec F001, clarification 27). A star is
// hidden when it belongs to the constellation being shown and to nothing else the author already has:
// not to another constellation, not visited, and not the star the author stands at. The store hides them
// (`StarStore.veil`); this module only decides who.

import type { KnowledgeId, QuestionId, SkySnapshot } from '../core/model';

/**
 * The stars to veil while the constellation of `questionId` shows itself, each once, in route order. None when
 * the sky has no such constellation. The current star (`standingAt`) is never among them.
 */
export function veiledStars(sky: SkySnapshot, questionId: QuestionId): readonly KnowledgeId[] {
  const shown = sky.constellations.find((c) => c.questionId === questionId);
  if (shown === undefined) return [];
  const kept = new Set<KnowledgeId>();
  if (sky.standingAt !== null) kept.add(sky.standingAt);
  for (const star of sky.stars) if (star.visited) kept.add(star.id);
  for (const other of sky.constellations) {
    if (other.questionId !== questionId) for (const id of other.steps) kept.add(id);
  }
  return [...new Set(shown.steps)].filter((id) => !kept.has(id));
}
