// The text of a card window, as pure functions: paragraphs with star words, the marks under the text and
// what the window offers (spec F002, clarifications 2, 8, 10, 14, 21). The window maps the codes to locale strings.

import type {
  Card,
  CardCheck,
  CardLink,
  KnowledgeId,
  KnowledgeView,
  KnownStar,
  Mention,
  Verification,
} from '../core/model';
import { wayMark, type WayMark } from './proposed';

/**
 * A piece of a paragraph: plain text; a word that is a star itself (a button that flies there); or a word of a
 * star a trial invented, which has no number to fly to (dim, not a button — clarification 14).
 */
export type Segment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'star'; readonly text: string; readonly to: KnowledgeId; readonly mention: Mention }
  | { readonly kind: 'dim'; readonly text: string; readonly mention: Mention };

/** A paragraph is a list of segments; the paragraphs of a description are divided by a blank line, as in F001. */
export type Paragraph = readonly Segment[];

const PARAGRAPH_BREAK = /\n{2,}/g;

/** The `[start, end)` ranges of the paragraphs of a text, in UTF-16 units. */
function paragraphRanges(text: string): [number, number][] {
  const ranges: [number, number][] = [];
  let start = 0;
  for (const match of text.matchAll(PARAGRAPH_BREAK)) {
    ranges.push([start, match.index]);
    start = match.index + match[0].length;
  }
  ranges.push([start, text.length]);
  return ranges;
}

/**
 * The paragraphs of a description with its star words. A mention outside the text, overlapping another one
 * or crossing a paragraph is skipped (the text stays plain); a mention with no target is a dim word.
 */
export function paragraphs(description: string, mentions: readonly Mention[]): readonly Paragraph[] {
  const usable = mentions.filter((mention) => mention.length > 0).sort((a, b) => a.start - b.start);
  return paragraphRanges(description).map(([from, to]) => {
    const segments: Segment[] = [];
    let at = from;
    for (const mention of usable) {
      const end = mention.start + mention.length;
      if (mention.start < at || end > to) continue; // before the cursor: overlap or an earlier paragraph; past the end: outside
      if (mention.start > at) segments.push({ kind: 'text', text: description.slice(at, mention.start) });
      const text = description.slice(mention.start, end);
      segments.push(
        mention.to === null
          ? { kind: 'dim', text, mention }
          : { kind: 'star', text, to: mention.to, mention },
      );
      at = end;
    }
    if (at < to) segments.push({ kind: 'text', text: description.slice(at, to) });
    return segments;
  });
}

/**
 * The mark line under a text. `checking` and `queued` are «created by AI · waiting for check» and
 * «· in the queue for check»; `ai_verified` and `ai_created` are the plain marks of F001; the two others
 * keep the F001 marks of a source and of a person.
 */
export type CardMark = 'checking' | 'queued' | Verification;

/** The mark of a text of the given verification and second pass (clarification 8). */
export function markOf(verification: Verification, check: CardCheck): CardMark {
  if (verification !== 'ai_created') return verification;
  if (check === 'pending') return 'checking';
  if (check === 'deferred') return 'queued';
  return 'ai_created'; // `failed` and `none`: no addition
}

export const checkMark = (card: Card): CardMark => markOf(card.verification, card.check);

/** What the knowledge book keeps of a saved card while a trial «more» is shown over it (clarification 21). */
export interface SavedBase {
  readonly verification: Verification;
  readonly check: CardCheck;
  readonly corrections: readonly string[];
  /** The length of the saved description (UTF-16 units): where the saved paragraph ends. */
  readonly savedLength: number;
}

/** The marks of a card window: under the first part, and the trial one (above a trial card, under a trial «more»). */
export interface CardMarks {
  /** The mark of the saved (or only) text. */
  readonly first: CardMark;
  /** The corrections of the second pass that go under `first`. */
  readonly corrections: readonly string[];
  /** `card`: the whole card is trial, the line stands above the mark; `more`: the line stands under the second paragraph. */
  readonly trial: 'card' | 'more' | null;
}

/**
 * The marks of a window. A trial «more» over a saved card keeps the saved paragraph's own mark (from
 * `savedBase`) and adds the trial one; a trial card has no second pass, its mark is the plain one.
 */
export function cardMarks(view: KnowledgeView, savedBase: SavedBase | null = null): CardMarks | null {
  const card = view.card;
  if (card === null) return null;
  if (view.trial === 'more' && savedBase !== null) {
    return {
      first: markOf(savedBase.verification, savedBase.check),
      corrections: savedBase.corrections,
      trial: 'more',
    };
  }
  // A trial of the links has no card to mark (it is `null` here by the check above); the type does not know.
  return {
    first: checkMark(card),
    corrections: card.corrections,
    trial: view.trial === 'links' ? null : view.trial,
  };
}

/** The star a word of the card flies to: the name is the word itself, the kind is the link's with the same target. */
export function mentionStar(card: Card, mention: Mention): KnownStar | null {
  if (mention.to === null) return null;
  const link = card.links.find((candidate) => candidate.to === mention.to);
  return {
    id: mention.to,
    name: card.description.slice(mention.start, mention.start + mention.length),
    kind: link?.kind ?? null,
  };
}

/** What a writing of the knowledge is doing, as the state machine of the game reports it. */
export interface WritingInput {
  readonly phase: 'none' | 'writing' | 'failed';
  readonly kind: 'card' | 'more' | 'links';
  /** The text of the service for a failed writing. */
  readonly error: string | null;
  /** Whether «Повторить» is offered after a failure; absent means yes (the service forbade it for a dry run). */
  readonly retry?: boolean;
}

/** What the window offers in the place of the button (clarifications 2 and 21). */
export type CardOffer =
  | { readonly offer: 'write' }
  | { readonly offer: 'more' }
  | { readonly offer: 'waiting'; readonly kind: 'card' | 'more' }
  | {
      readonly offer: 'failed';
      readonly kind: 'card' | 'more';
      readonly error: string | null;
      /** No «Повторить»: the same refusal would come again (404, 403 `dry-run-forbidden`). Absent when offered. */
      readonly retry?: false;
    }
  | { readonly offer: 'nothing' }
  /** A star only the page knows: the line «знание из пробного ответа — карточку не написать» (F002 1.1). */
  | { readonly offer: 'unsaved' };

/**
 * The offer of the window: «write» for a knowledge with no card (with an article, without it, a foreign
 * star), «waiting» while a writing is on (here or on another device), «failed» with a retry of what failed,
 * «more» for a saved card that is not extended, nothing for a trial or an extended card, and «unsaved» for
 * a star the service does not know. While the links are searched (here or elsewhere) the slot is empty: the
 * line of the search is `linksOffer`'s, and the one lock of the knowledge would refuse a card; a failed
 * search leaves the slot as it was.
 */
export function cardOffer(view: KnowledgeView, writing: WritingInput): CardOffer {
  if (view.pageOnly === true) return { offer: 'unsaved' };
  if (writing.phase === 'writing') {
    return writing.kind === 'links' ? { offer: 'nothing' } : { offer: 'waiting', kind: writing.kind };
  }
  // A writing begun elsewhere after a local failure wins: wait, no «Повторить» (clarification 7).
  if (view.cardWriting) return { offer: 'waiting', kind: view.card === null ? 'card' : 'more' };
  if (view.linksWriting) return { offer: 'nothing' };
  if (writing.phase === 'failed' && writing.kind !== 'links') {
    const failed = { offer: 'failed', kind: writing.kind, error: writing.error } as const;
    return writing.retry === false ? { ...failed, retry: false } : failed;
  }
  if (view.card === null) return { offer: 'write' };
  if (view.trial !== null || view.card.extended) return { offer: 'nothing' };
  return { offer: 'more' };
}

/** What the window offers about the links of the star (clarifications 23 and 24). */
export type LinksOffer =
  | { readonly offer: 'show' }
  | { readonly offer: 'ask' }
  | { readonly offer: 'waiting' }
  | { readonly offer: 'failed'; readonly error: string | null; readonly retry: boolean }
  | { readonly offer: 'none' };

/**
 * The links part of the window. A search going on (here or elsewhere) is a line without a button; a failed one
 * is its error with «Повторить». Otherwise the button: «show» where the star has ways, «ask» where it has no
 * card and no ways (the press calls the AI, as `CardActions.links` decides), nothing for a card with no ways, a
 * star only the page knows, a service without the address, and during a flight. A card written, here or
 * elsewhere, keeps the AI out; the ways of the star are still shown.
 */
/**
 * The links the window lists: the card's. A star without a card that the sky no longer shows (its page was
 * turned) cannot show its ways in the sky, so the window lists them: links the AI found stay in reach
 * (clarification 24).
 */
export function listedLinks(view: KnowledgeView, onSky: boolean): readonly ListedLink[] {
  if (view.card !== null) return view.card.links.map((link) => ({ link, mark: null }));
  // The ways keep the marks of their plates in the sky (constitution, article 10): «создано ИИ» and «✓».
  return onSky ? [] : view.ways.map((way) => ({ link: way, mark: wayMark(view, way) }));
}

/** A link the window lists, with the mark of a way the AI proposed; `null` for a card's link (the card is marked). */
export interface ListedLink {
  readonly link: CardLink;
  readonly mark: WayMark | null;
}

export function linksOffer(
  view: KnowledgeView,
  writing: WritingInput,
  flying: boolean,
  onSky = true,
): LinksOffer {
  if (view.pageOnly === true) return { offer: 'none' };
  if (writing.kind === 'links' && writing.phase === 'writing') return { offer: 'waiting' };
  if (view.linksWriting) return { offer: 'waiting' };
  // A card or ways that came since, here or elsewhere, win over a local failure of the links (clarification 7).
  const overtaken = view.cardWriting || view.card !== null || view.ways.length > 0;
  if (writing.kind === 'links' && writing.phase === 'failed' && !overtaken) {
    // During a flight the text stays, «Повторить» waits with the other buttons.
    return { offer: 'failed', error: writing.error, retry: writing.retry !== false && !flying };
  }
  if (flying) return { offer: 'none' };
  // A star the sky no longer shows (its page was turned) has nowhere to show its ways: the card lists them.
  if (view.ways.length > 0) return onSky ? { offer: 'show' } : { offer: 'none' };
  const cardBusy = view.cardWriting || writing.phase === 'writing';
  return view.card === null && view.linksAsk && !cardBusy ? { offer: 'ask' } : { offer: 'none' };
}
