// The ways of the current star (task T20; game design, section 8; §45). The explorer sees three ways at
// a time and pages through the rest, the counter falling; the atlas mode shows every link of the card at
// once. One step of a route is always offered on its own: «дальше по маршруту». The area of a way from
// the fog is asked once per knowledge and remembered until the page reloads (spec F001, clarification 4).

import type {
  Card,
  CardLink,
  ConstellationInfo,
  KnowledgeId,
  KnowledgeView,
  LargeArea,
  LinkFamily,
  Way,
} from './model';
import type { AtlasApi } from './ports';

/** How many ways the explorer sees at a time. */
export const WAYS_PER_PAGE = 3;

export type WaysMode = 'explorer' | 'atlas';

/** The ways the star shows now. */
export interface WaysShown {
  readonly ways: readonly Way[];
  /** Ways not yet shown by «Другие пути»; 0 when the button starts over or there is nothing more. */
  readonly remaining: number;
  /** Whether «Другие пути» has anything to show. */
  readonly canPage: boolean;
}

const hasTarget = (link: CardLink): link is Way => link.to !== null;

/**
 * The ways of a star with a card: its links that lead somewhere. A link without a target (a trial card's
 * invented knowledge) is no way. A trial card with no link that has a target keeps the ways it had.
 */
function cardWays(view: KnowledgeView, card: Card): readonly Way[] {
  const targeted = card.links.filter(hasTarget);
  // Only a trial card keeps the ways the star had; a trial «more» stands on the saved card and its links.
  return targeted.length === 0 && view.trial === 'card' ? view.ways : targeted;
}

/**
 * Every way the star of `view` has. With a card, the ways are the card's links; the rule by the article's
 * links gives the first ways only while there is no card (constitution, article 11). A card without links
 * shows no ways: on purpose.
 */
export function starWays(view: KnowledgeView): readonly Way[] {
  return view.card === null ? view.ways : cardWays(view, view.card);
}

/** Whether two sets of ways draw the same: the same targets, families and captions, in the same order. */
export function sameWays(a: readonly Way[], b: readonly Way[]): boolean {
  return (
    a.length === b.length &&
    a.every((way, i) => {
      const other = b[i];
      return other?.to === way.to && other.family === way.family && other.label === way.label;
    })
  );
}

/** The ways of `view` in `mode`, page `page` (from 0; wraps around). */
export function waysShown(view: KnowledgeView, mode: WaysMode, page: number): WaysShown {
  if (mode === 'atlas' && view.card !== null) {
    return { ways: cardWays(view, view.card), remaining: 0, canPage: false };
  }
  const all = starWays(view);
  const pages = Math.max(Math.ceil(all.length / WAYS_PER_PAGE), 1);
  const at = ((page % pages) + pages) % pages;
  const start = at * WAYS_PER_PAGE;
  return {
    ways: all.slice(start, start + WAYS_PER_PAGE),
    remaining: Math.max(all.length - start - WAYS_PER_PAGE, 0),
    canPage: pages > 1,
  };
}

/**
 * The next step of the route the author is on: the route that holds `current` and, when the author came
 * from a star, the one where that star is the step before. `null` at the end of a route or off routes.
 */
export function nextOnRoute(
  constellations: readonly ConstellationInfo[],
  current: KnowledgeId,
  cameFrom: KnowledgeId | null,
): KnowledgeId | null {
  const places = constellations.flatMap((c) =>
    c.steps.flatMap((id, i) => (id === current ? [{ c, i }] : [])),
  );
  // The route the author came along decides, even when it ends here; only then a route going on.
  const followed = cameFrom === null ? undefined : places.find(({ c, i }) => c.steps[i - 1] === cameFrom);
  const chosen = followed ?? places.filter(({ c, i }) => i + 1 < c.steps.length).at(-1);
  return chosen === undefined ? null : (chosen.c.steps[chosen.i + 1] ?? null);
}

/** The family of the way from the star of `view` to `id`, among its links that have a target and its ways. */
export function familyTo(view: KnowledgeView | null, id: KnowledgeId): LinkFamily | null {
  const all: readonly CardLink[] = [...(view?.card?.links ?? []), ...(view?.ways ?? [])];
  return all.find((way) => way.to === id)?.family ?? null;
}

/** Large areas of the knowledge ways lead to, asked once each (spec F001, clarification 4). */
export class AreaMemory {
  private readonly known = new Map<KnowledgeId, Promise<LargeArea | null>>();

  constructor(private readonly api: AtlasApi) {}

  /** The main large area of `id`; `null` when it has none or the service could not tell. */
  areaOf(id: KnowledgeId): Promise<LargeArea | null> {
    const asked = this.known.get(id);
    if (asked !== undefined) return asked;
    const forget = (): null => {
      // Not remembered: the next hover asks again.
      this.known.delete(id);
      return null;
    };
    const answer = this.api
      .knowledge(id)
      .then((result) => (result.ok ? (result.value.largeAreas[0] ?? null) : forget()))
      .catch(forget);
    this.known.set(id, answer);
    return answer;
  }
}
