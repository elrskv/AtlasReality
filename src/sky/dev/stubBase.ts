// The knowledge as the stub's universe has it, before any card was written from the sky (spec F002, T09).

import { WORLD, WORLD_LINKS } from './linkStars.ts';
import { KNOWLEDGE, WITH_CARD, type StubKnowledge } from './universe.ts';
import type { StubWay } from './stubCardBody.ts';

/** How many ways a star shows before the rest lie in the fog. */
const FIRST_WAYS = 3;
/** Ways beyond the known links that the fog pretends to hold, so the counter has something to count. */
const EXTRA_FOG = 7;

/** The text of a card the universe itself gave a knowledge. */
export const baseDescription = (knowledge: StubKnowledge): string =>
  `${knowledge.name}: выдуманное описание для разработки неба.`;

export function knowledgeOf(id: number): StubKnowledge {
  const knowledge = WORLD.find((entry) => entry.id === id);
  if (knowledge === undefined) throw new Error(`The universe has no knowledge ${String(id)}`);
  return knowledge;
}

/** The links of a knowledge as the universe has them. */
export function baseLinks(knowledge: StubKnowledge): StubWay[] {
  return WORLD_LINKS.filter((l) => l.from === knowledge.id || l.to === knowledge.id).map((l) => {
    const other = knowledgeOf(l.from === knowledge.id ? l.to : l.from);
    return {
      to: other.id,
      name: other.name,
      kind: other.kind,
      family: l.family,
      label: l.label,
      claim: null,
      status: null,
    };
  });
}

/** The knowledge as a read gives it when the stub has written nothing into its card. */
export function baseView(knowledge: StubKnowledge): Record<string, unknown> {
  const links = baseLinks(knowledge);
  const hasCard = WITH_CARD.has(knowledge.id);
  const ways = links
    .slice(0, FIRST_WAYS)
    .map((way) => (hasCard ? way : { ...way, family: null, label: null, claim: null, status: null }));
  const areaNodes = KNOWLEDGE.filter(
    (e) => e.kind === 'concept' && e.largeAreas[0] === knowledge.largeAreas[0],
  )
    .filter((e) => e.id !== knowledge.id)
    .slice(0, 2)
    .map((e) => ({ id: e.id, name: e.name }));
  return {
    id: knowledge.id,
    name: knowledge.name,
    origin: knowledge.kind === null ? 'ai' : 'wikipedia',
    kind: knowledge.kind,
    generality: knowledge.generality,
    largeAreas: knowledge.largeAreas,
    areaNodes,
    articleStart: knowledge.articleStart,
    ways,
    fogCount: Math.max(0, links.length - ways.length) + (knowledge.kind === null ? 0 : EXTRA_FOG),
    card: hasCard
      ? {
          description: baseDescription(knowledge),
          verification: 'ai_created',
          check: 'none',
          extended: false,
          corrections: [],
          mentions: [],
          links,
        }
      : null,
    cardWriting: false,
    cardWritingP50Seconds: 8,
  };
}
