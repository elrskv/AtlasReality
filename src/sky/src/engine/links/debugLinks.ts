// The links as drawn, for the tester (spec F001 1.3, criteria 8 and 9): with `?debug` the page gets
// `atlasLinks()`, which returns the routes, the ways with their colour and whether their neighbour star is
// loaded, how many trail ribbons there are, whether the crowd thinning is on, and the light of the way under
// the cursor. It reads what the game already keeps; nothing is made per frame, nothing changes with the flag.

import type { ReadonlySignal } from '@preact/signals-core';
import type { LinkGlow } from '../../game/sky/linkGlow';
import type { LinkSet } from '../../game/sky/linkSet';
import type { KnowledgeId } from '../../game/core/model';
import { linkColour } from './ribbonBuffers';

type Colour = [number, number, number];

export interface LinksSeen {
  readonly routes: { from: KnowledgeId; to: KnowledgeId; colour: Colour }[];
  readonly ways: { to: KnowledgeId; colour: Colour; loaded: boolean }[];
  readonly trail: number;
  /** More than 20 ways: the dashes thin out near the star (`LINK.crowd`). */
  readonly crowded: boolean;
  /** The way coming up under the cursor and the one going out, each with its share of light 0–1. */
  readonly glow: {
    lit: { to: KnowledgeId; light: number } | null;
    fading: { to: KnowledgeId; light: number } | null;
  };
}

/** What is read: `SkyLinks` is such a source. */
export interface LinksSource {
  readonly set: ReadonlySignal<LinkSet>;
  readonly glow: Pick<LinkGlow, 'litId' | 'litK' | 'fadingId' | 'fadingK'>;
}

const cell = (id: number, light: number): { to: KnowledgeId; light: number } | null =>
  id < 0 ? null : { to: id, light };

/** Puts `atlasLinks` on the page with `?debug`; returns the reader it put there, or null. */
export function exposeLinks(
  links: LinksSource,
  search: string,
  page: object = window,
): (() => LinksSeen) | null {
  if (!new URLSearchParams(search).has('debug')) return null;
  const read = (): LinksSeen => {
    const set = links.set.value;
    const routes = set.links.filter((l) => l.kind === 'route');
    const ways = set.links.filter((l) => l.kind === 'way');
    return {
      routes: routes.map((l) => ({ from: l.from, to: l.to, colour: [...linkColour(l)] })),
      ways: ways.map((l) => ({ to: l.to, colour: [...linkColour(l)], loaded: l.generality !== null })),
      trail: set.links.filter((l) => l.kind === 'trail').length,
      crowded: set.crowded,
      glow: {
        lit: cell(links.glow.litId, links.glow.litK),
        fading: cell(links.glow.fadingId, links.glow.fadingK),
      },
    };
  };
  Object.defineProperty(page, 'atlasLinks', { value: read, configurable: true });
  return read;
}
