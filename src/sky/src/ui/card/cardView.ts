// What the card window shows, decided from the state as pure functions (spec F002, clarifications 2, 8, 9, 14,
// 21). The components only draw what these return; no game logic sits in them (standard «frontend», the ui layer).

import {
  cardMarks,
  paragraphs,
  type CardMarks,
  type Paragraph,
  type SavedBase,
} from '../../game/card/cardText';
import type { Writing } from '../../game/card/cardWriting';
import type { CardLink, KnowledgeView, LinkStatus } from '../../game/core/model';

/** The wait of a writing as the window words it: the counter and the usual time (spec F002, item 2). */
export interface Wait {
  readonly kind: 'card' | 'more' | 'links';
  /** Whole seconds since the press; `null` when the sky has no press to count from. */
  readonly elapsed: number | null;
  /** The service's median time, whole seconds; `null` when it is not known (never known for the links). */
  readonly typical: number | null;
}

/**
 * The counter of a wait. `writing` is the writing of the knowledge, if the sky holds one; a clock that stands
 * behind the press (another device's clock) counts zero, never a negative time. The search of links has no
 * median (clarification 24): the window counts the seconds and says nothing of the usual time.
 */
export function waitOf(
  kind: 'card' | 'more' | 'links',
  writing: Writing | undefined,
  now: number,
  viewMedian: number,
): Wait {
  const median = kind === 'links' ? 0 : (writing?.p50 ?? viewMedian);
  return {
    kind,
    elapsed: writing === undefined ? null : Math.max(0, Math.floor((now - writing.pressedAt) / 1000)),
    typical: median > 0 ? Math.round(median) : null,
  };
}

/** The text of a card window split for drawing: paragraphs above the mark and paragraphs below it. */
export interface TextLayout {
  /** The paragraphs up to the mark: the whole description, or the saved part under a trial «more». */
  readonly head: readonly Paragraph[];
  /** The trial «more» paragraphs under the saved mark; empty otherwise. */
  readonly tail: readonly Paragraph[];
  readonly marks: CardMarks;
}

/** The layout of a view that has a card; `null` for a view without one. */
export function textLayout(view: KnowledgeView, base: SavedBase | null): TextLayout | null {
  const card = view.card;
  const marks = cardMarks(view, base);
  if (card === null || marks === null) return null;
  const all = paragraphs(card.description, card.mentions);
  if (marks.trial !== 'more' || base === null) return { head: all, tail: [], marks };
  // The saved text ends at a paragraph's end, so its paragraph count is the number of the first ones.
  const saved = paragraphs(card.description.slice(0, base.savedLength), []).length;
  return { head: all.slice(0, saved), tail: all.slice(saved), marks };
}

/** The statuses that get a word: an established fact says nothing, to keep the line quiet (clarification 9). */
export type LinkWord = Exclude<LinkStatus, 'established'>;

/** A link of the card as the window draws it. */
export interface LinkParts {
  /** No target (a trial's invented knowledge): dim text, not a button. */
  readonly dim: boolean;
  /** The line «how they are bound», or `null` when there is none. */
  readonly claim: string | null;
  /** The status word's key, or `null` for a fact, a way from the rule and a missing status. */
  readonly word: LinkWord | null;
}

export function linkParts(link: CardLink): LinkParts {
  const claim = link.claim?.trim() ?? '';
  const status = link.status;
  return {
    dim: link.to === null,
    claim: claim === '' ? null : claim,
    word: status === null || status === 'established' ? null : status,
  };
}
