// Shared ground for the tests of the links show. Only tests import this module.

import { signal, type Signal } from '@preact/signals-core';
import { LinksShow, type ShowBook, type ShowCamera } from './linksShow';
import type { KnowledgeId, KnowledgeView, Way } from '../core/model';
import { knowledgeView, way } from '../core/testing';
import type { ViewMemory } from '../camera/framing';
import { StarStore, type Star } from '../sky/stars';
import type { WaysTurn } from '../sky/waysTurn';
import { WAYS_FADE_SECONDS } from '../sky/waysTurn';
import { CardSky } from './cardSky';
import type { Vec3 } from '../core/vec';

/** A camera that only remembers where it was sent; `log` has what it was told. */
export class FakeCamera implements ShowCamera {
  position: Vec3 = [0, 0, 0];
  readonly log: string[] = [];

  remember(): ViewMemory {
    this.log.push('remember');
    return {
      orbit: { target: this.position, distance: 1, yaw: 0, pitch: 0 },
      aim: { level: 'sky', distance: 1 },
    };
  }

  restore(memory: ViewMemory): void {
    this.log.push('restore');
    this.position = memory.orbit.target;
  }

  star(position: Vec3): void {
    this.log.push('star');
    this.position = position;
  }
}

/** The knowledge the sky holds, as a test sets it. */
export class FakeBook implements ShowBook {
  readonly views = signal<ReadonlyMap<KnowledgeId, KnowledgeView>>(new Map());

  set(view: KnowledgeView): void {
    this.views.value = new Map(this.views.value).set(view.star.id, view);
  }

  view(id: KnowledgeId): KnowledgeView | undefined {
    return this.views.value.get(id);
  }

  peekView(id: KnowledgeId): KnowledgeView | undefined {
    return this.views.peek().get(id);
  }

  canonicalId(id: KnowledgeId): KnowledgeId {
    return id;
  }
}

const place = (id: number): Star => ({
  id,
  name: `star ${String(id)}`,
  kind: null,
  largeArea: null,
  generality: id,
  position: [id * 10, 0, 0],
  visited: false,
});

/** The ways `from`..`from + count - 1`. */
export const waysTo = (from: number, count: number): Way[] =>
  Array.from({ length: count }, (_, i) => way(from + i, 'cause'));

export interface ShowBench {
  readonly store: StarStore;
  readonly book: FakeBook;
  readonly camera: FakeCamera;
  readonly turn: WaysTurn;
  readonly standingAt: Signal<KnowledgeId | null>;
  readonly card: Signal<KnowledgeId | null>;
  readonly ready: Signal<boolean>;
  readonly revealing: Signal<boolean>;
  readonly show: LinksShow;
  /** The card's own part of the sky: its turn is the shared one. */
  readonly cardSky: CardSky;
  /** The knowledge the journey draws; `refresh` (called by the card's turn) puts the newest in it. */
  readonly drawn: Signal<KnowledgeView | null>;
  /** One frame of the game: the card's turn, then the show. */
  readonly frame: (seconds: number) => void;
  /** Let the turns run to their end. */
  readonly settle: () => void;
}

/** The card's part of the sky over a journey that stands at `standingAt` and draws `drawn`. */
function cardSkyOver(
  book: FakeBook,
  standingAt: Signal<KnowledgeId | null>,
  drawn: Signal<KnowledgeView | null>,
): CardSky {
  return new CardSky({
    book,
    journey: {
      standingAt,
      knowledge: drawn,
      refresh: (view) => {
        drawn.value = view;
      },
    },
    writing: { entries: signal(new Map()) },
    texts: { writing: '', noWays: '', noWaysMore: '' },
  });
}

/** A sky of stars 1..9 where the author stands at 1; stars 1 and 2 know their ways, star 3 has none. */
export function bench(): ShowBench {
  const store = new StarStore();
  store.put('sky', { stars: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(place), threads: [] });
  const book = new FakeBook();
  const camera = new FakeCamera();
  const standingAt = signal<KnowledgeId | null>(1);
  const card = signal<KnowledgeId | null>(null);
  const ready = signal(false);
  const revealing = signal(false);
  book.set(knowledgeView(1, waysTo(4, 5)));
  book.set(knowledgeView(2, waysTo(5, 2)));
  book.set(knowledgeView(3, []));
  const drawn = signal<KnowledgeView | null>(book.peekView(1) ?? null);
  const cardSky = cardSkyOver(book, standingAt, drawn);
  const turn = cardSky.turn;
  const show = new LinksShow({
    store,
    book,
    camera,
    turn,
    journey: { standingAt, card },
    answer: { ready, revealing },
  });
  const frame = (seconds: number): void => {
    cardSky.advance(seconds);
    show.advance();
  };
  const settle = (): void => {
    for (let i = 0; i < 6; i++) frame(WAYS_FADE_SECONDS);
  };
  return {
    store,
    book,
    camera,
    turn,
    standingAt,
    card,
    ready,
    revealing,
    show,
    cardSky,
    drawn,
    frame,
    settle,
  };
}
