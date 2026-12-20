// The made-up card of the stand-in service (spec F002, task T09): a description with star words, and links to
// stars of the made-up universe. Nothing here comes from the author's layer.

import type { components } from '../src/api/types.gen.ts';
import { KNOWLEDGE, type Family, type StubKnowledge } from './universe.ts';

type WireLinkStatus = components['schemas']['EpistemicStatus'];

export interface StubWay {
  readonly to: number | null;
  readonly name: string;
  readonly kind: string | null;
  readonly family: Family;
  readonly label: string;
  /** The links of the universe's own cards carry no claim and no status. */
  readonly claim: string | null;
  readonly status: WireLinkStatus | null;
  /** B004: the target is a knowledge of the registry. The universe's own links do not say; a read fills it. */
  readonly confirmed?: boolean;
}

/** B004 `confirmed`: the target is a star with an article (a registry knowledge), not one the AI made. */
export const isConfirmed = (to: number | null, kind: string | null): boolean => to !== null && kind !== null;

export interface StubMention {
  readonly start: number;
  readonly length: number;
  readonly to: number | null;
}

export interface StubCardBody {
  readonly description: string;
  readonly links: readonly StubWay[];
  readonly mentions: readonly StubMention[];
}

/** How the made-up card ends: a sentence the check may correct, or a plain one. */
export const TAIL = {
  plain: 'На этом выдуманная карточка кончается.',
  raw: 'Дата здесь указана неточно.',
  fixed: 'Дата здесь уточнена.',
} as const;

/** What a card built for the trial looks like: its second link leads to a star that was made up. */
export type Invention = 'none' | 'known' | 'trial';

const FAMILY_ORDER: readonly Family[] = ['explanation', 'cause', 'structure', 'history'];
const LABELS: Record<Family, string> = {
  explanation: 'объясняется',
  application: 'применяется',
  kinship_dispute: 'родственно',
  structure: 'состоит из',
  history: 'история',
  cause: 'зависит от',
};
const STATUSES: readonly WireLinkStatus[] = ['established', 'theory', 'hypothesis', 'interpretation'];
const LINK_COUNT = 4;
/** Step between the stars a card links to; 4 is not a divisor of the pool, so the links differ. */
const STRIDE = 4;
const TRIAL_NAME = 'Выдуманное знание пробы';

/** The star without an article that the AI «made up»: a real one in the universe, no registry behind it. */
const INVENTED = KNOWLEDGE.find((entry) => entry.kind === null);

export const wayTo = (index: number, to: number | null, name: string, kind: string | null): StubWay => {
  const family = FAMILY_ORDER[index % FAMILY_ORDER.length] ?? 'cause';
  return {
    to,
    name,
    kind,
    family,
    label: LABELS[family],
    claim: `${name} — выдуманное утверждение о связи.`,
    status: STATUSES[index % STATUSES.length] ?? 'theory',
    confirmed: isConfirmed(to, kind),
  };
};

const neighbours = (star: StubKnowledge): StubKnowledge[] => {
  const pool = KNOWLEDGE.filter((entry) => entry.id !== star.id && entry.kind !== null);
  return Array.from({ length: LINK_COUNT }, (_, i) => pool[(star.id + i * STRIDE) % pool.length]).flatMap(
    (entry) => (entry === undefined ? [] : [entry]),
  );
};

/** The card of `star`: four links, the first two named in the text; `invention` swaps the second link. */
export function buildCard(star: StubKnowledge, invention: Invention, tail: string): StubCardBody {
  const links = neighbours(star).map((entry, i) => {
    if (i === 1 && invention === 'trial') return wayTo(i, null, TRIAL_NAME, null);
    if (i === 1 && invention === 'known' && INVENTED !== undefined) {
      return wayTo(i, INVENTED.id, INVENTED.name, INVENTED.kind);
    }
    return wayTo(i, entry.id, entry.name, entry.kind);
  });
  const [first, second] = links;
  let description = `${star.name} — выдуманная карточка. Она связана с `;
  const mentions: StubMention[] = [];
  for (const [i, way] of [first, second].entries()) {
    if (way === undefined) continue;
    mentions.push({ start: description.length, length: way.name.length, to: way.to });
    description += way.name + (i === 0 ? ' и ' : '');
  }
  return { description: `${description}. ${tail}`, links, mentions };
}

/** How many links a card holds at most, and how many «Ещё» adds at most (B003 plan, «Ещё»). */
export const MAX_LINKS = 8;
const NEW_LINKS = 2;

/**
 * The links «Ещё» adds: new targets only, so not a star the card links to already and not one the check
 * removed (`removed`, by name); at most two, and never beyond MAX_LINKS in all.
 */
export function continuationLinks(
  star: StubKnowledge,
  have: readonly StubWay[],
  removed: readonly string[],
): StubWay[] {
  const taken = new Set([star.name, ...have.map((way) => way.name), ...removed]);
  const pool = KNOWLEDGE.filter((entry) => entry.kind !== null && !taken.has(entry.name));
  const count = Math.max(0, Math.min(NEW_LINKS, MAX_LINKS - have.length, pool.length));
  return Array.from({ length: count }, (_, i) => pool[(star.id * 3 + i * STRIDE) % pool.length]).flatMap(
    (entry, i) => (entry === undefined ? [] : [wayTo(have.length + i, entry.id, entry.name, entry.kind)]),
  );
}

/** The paragraph «Ещё» adds. */
export const moreParagraph = (star: StubKnowledge): string =>
  `\n\nПродолжение: ещё один выдуманный абзац про «${star.name}» — для проверки кнопки «Ещё».`;
