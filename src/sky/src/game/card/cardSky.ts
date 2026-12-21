// What the card does to the sky (spec F002, plan decisions 6 and 7): when the knowledge of the star the
// author stands at is accepted with other ways, the ways turn (`WaysTurn`) and the journey draws the new
// knowledge in the middle of the turn; and the second line under the names of the stars — «пишется…» at the
// stars being written, «путей нет…» at the current star whose saved card has no link left.

import { computed, effect, type ReadonlySignal } from '@preact/signals-core';
import type { CardWriting } from './cardWriting';
import type { Journey } from '../journey/journey';
import type { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeId } from '../core/model';
import { WaysTurn } from '../sky/waysTurn';
import { sameWays, starWays } from '../sky/ways';

/** The words of the second line (from the locale). */
export interface CardSkyTexts {
  /** Under a star whose card is being written. */
  readonly writing: string;
  /** Under a star whose links are being sought (a writing of the kind `links`); `writing` when not given. */
  readonly linksWriting?: string;
  /** Under the current star whose saved card has no way: «Назад» is the way out. */
  readonly noWays: string;
  /** The same while the card can still be extended with «Ещё». */
  readonly noWaysMore: string;
}

export interface CardSkyDeps {
  readonly book: Pick<KnowledgeBook, 'view' | 'canonicalId'>;
  readonly journey: Pick<Journey, 'standingAt' | 'knowledge' | 'refresh'>;
  readonly writing: Pick<CardWriting, 'entries'>;
  readonly texts: CardSkyTexts;
}

export class CardSky {
  /** The turn of the ways; the engine reads its `alpha` and `grow`, the game's frame advances it. */
  readonly turn = new WaysTurn();
  /** The second line of the label by the knowledge it belongs to. */
  readonly notes: ReadonlySignal<ReadonlyMap<KnowledgeId, string>>;
  private standing: KnowledgeId | null;
  /** A change of the knowledge was met during a fade: look again when the fade is over. */
  private stale = false;
  private readonly stop: () => void;

  constructor(private readonly deps: CardSkyDeps) {
    const { journey, writing, texts } = deps;
    this.standing = journey.standingAt.peek();
    this.notes = computed(() => {
      const notes = new Map<KnowledgeId, string>();
      for (const [id, entry] of writing.entries.value) {
        // A writing is kept by the number pressed; the star may be drawn under it or under the canonical one.
        if (entry.phase === 'writing') {
          const text = entry.kind === 'links' ? (texts.linksWriting ?? texts.writing) : texts.writing;
          notes.set(id, text);
          notes.set(deps.book.canonicalId(id), text);
        }
      }
      const at = journey.standingAt.value;
      const shown = journey.knowledge.value;
      const latest = at === null ? undefined : deps.book.view(at);
      // The card is the newest one; the line waits for the swap, so it never stands over ways still drawn.
      if (at !== null && !notes.has(at) && shown !== null && starWays(shown).length === 0) {
        // A trial «more» keeps the saved card under it: still no way, and «Ещё» is spent (clarification 17).
        const card = latest === undefined || latest.trial === 'card' ? null : latest.card;
        if (latest !== undefined && card !== null && starWays(latest).length === 0) {
          notes.set(at, card.extended || latest.trial === 'more' ? texts.noWays : texts.noWaysMore);
        }
      }
      return notes;
    });
    this.stop = effect(() => {
      const at = journey.standingAt.value;
      if (at !== this.standing) {
        // The author left the star: its ways are gone, the turn is no one's.
        this.standing = at;
        this.turn.cancel();
      }
      this.watch(at);
    });
  }

  /** The game's frame: the turn goes on; a change the card met while the turn was fading is taken up when it is over. */
  advance(seconds: number): void {
    this.turn.advance(seconds);
    if (this.stale && !this.turn.fading) {
      this.stale = false;
      this.watch(this.standing);
    }
  }

  dispose(): void {
    this.stop();
    this.turn.cancel();
  }

  /** The book accepted something: other ways at the star the author stands at start a turn. */
  private watch(at: KnowledgeId | null): void {
    if (at === null) return;
    // Read in any case: the effect keeps following the book while a turn fades (it takes the newest at its swap).
    const other = this.differs(at);
    if (!other) return;
    if (this.turn.fading) {
      // The turn is fading to a swap that may not be ours (a show's): the change waits for the turn's end.
      this.stale = true;
      return;
    }
    this.turn.begin(() => {
      this.swap(at);
    });
  }

  /** The middle of the turn: the newest knowledge of the star replaces the one drawn, if the author is still there. */
  private swap(at: KnowledgeId): void {
    const { journey, book } = this.deps;
    const latest = book.view(at);
    if (journey.standingAt.peek() !== at || latest === undefined || !this.differs(at)) {
      this.turn.cancel();
      return;
    }
    journey.refresh(latest);
  }

  /**
   * The knowledge the book holds of `at` draws other ways than the one the journey shows. Tracked in the effect on
   * both sides: whichever changes last is compared. The same ways with a card where there was none are taken
   * quietly, with no turn: atlas mode reads the card (all its links at once, no pages).
   */
  private differs(at: KnowledgeId): boolean {
    const { journey, book } = this.deps;
    const latest = book.view(at);
    const shown = journey.knowledge.value;
    if (latest === undefined || shown === null || shown.star.id !== latest.star.id) return false;
    if (!sameWays(starWays(shown), starWays(latest))) return true;
    if ((shown.card === null) !== (latest.card === null) && !this.turn.fading) journey.refresh(latest);
    return false;
  }
}
