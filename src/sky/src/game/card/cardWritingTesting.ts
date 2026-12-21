// Shared ground for the tests of the writing state machine. Only tests import this module.

import { CardWriting, type CardWritingDeps } from './cardWriting';
import { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeView, WrittenKnowledge } from '../core/model';
import type { AtlasApi, OutcomeSink, WritingEnd, WritingNote } from '../core/ports';
import { ok, type Result } from '../core/result';
import { cardOf, FakeSight, knowledgeView, ManualClock, MemoryNotes, stubApi, way } from '../core/testing';

export const TEXTS = { noLink: 'no link', notWritten: 'not written', notExtended: 'not extended' };

/** Knowledge `id` with no card, a saved card, or an extended one; `writing`: a card is being written. */
export const view = (id: number, card: 'none' | 'plain' | 'extended', writing = false): KnowledgeView => ({
  ...knowledgeView(id, [], card === 'none' ? null : cardOf([], { extended: card === 'extended' })),
  cardWriting: writing,
});

/** Knowledge 1 as the service shows it while links are asked for, or after: with or without ways. */
export const linksView = (
  opts: { writing?: boolean; ways?: boolean; cardWriting?: boolean } = {},
): KnowledgeView => ({
  ...view(1, 'none', opts.cardWriting ?? false),
  linksWriting: opts.writing ?? false,
  ways: opts.ways === true ? [way(2), way(3)] : [],
});

export const written = (v: KnowledgeView, dry = false): Result<WrittenKnowledge> =>
  ok({ view: v, dry, untargeted: 0 });

/** The answers of the service, scripted: the last of them repeats. */
export function script<T>(first: Result<T>, ...rest: Result<T>[]): () => Promise<Result<T>> {
  const all = [first, ...rest];
  let at = 0;
  return () => Promise.resolve(all[Math.min(at++, all.length - 1)] ?? first);
}

/** The ends of writings as words, in the order they come; a ready end is heard as the buzz, then the message. */
function recordOutcomes(events: string[]): OutcomeSink {
  const words = { card: ['written', 'notice-failed'], more: ['extended', 'notice-more-failed'] } as const;
  return {
    settled: ({ id, kind, result, name, reason }) => {
      if (kind === 'links') return;
      if (result === 'ready') events.push('buzz', `${words[kind][0]} ${String(id)} ${name}`);
      else events.push(`${words[kind][1]} ${String(id)} ${name} ${reason}`);
    },
    retried: (id) => events.push(`notice-retried ${String(id)}`),
  };
}

export interface Rig {
  readonly clock: ManualClock;
  readonly sight: FakeSight;
  readonly notes: MemoryNotes;
  /** What the ports were told, in order. */
  readonly events: string[];
  /** The ends told, whole. */
  readonly ends: WritingEnd[];
  /** The time of every read of a knowledge. */
  readonly reads: number[];
  /** The knowledge handed to the watch. */
  readonly saved: number[];
  readonly writing: CardWriting;
  readonly book: KnowledgeBook;
}

/** The number of the rig's tab, unless another is given. */
export const TAB = 'tab1';

export interface RigOptions {
  readonly dry?: boolean;
  /** Another tab of the same browser: the notes and the clock are shared, the tab number is its own. */
  readonly notes?: MemoryNotes;
  readonly clock?: ManualClock;
  readonly tab?: string;
}

export function rig(api: Partial<AtlasApi>, options: RigOptions = {}): Rig {
  const clock = options.clock ?? new ManualClock();
  const sight = new FakeSight();
  const notes = options.notes ?? new MemoryNotes();
  const events: string[] = [];
  const ends: WritingEnd[] = [];
  const words = recordOutcomes(events);
  const reads: number[] = [];
  const saved: number[] = [];
  const book = new KnowledgeBook(
    stubApi({
      ...api,
      knowledge: (id) => {
        reads.push(clock.time);
        return api.knowledge === undefined ? stubApi().knowledge(id) : api.knowledge(id);
      },
    }),
  );
  let marks = 0;
  const deps: CardWritingDeps = {
    book,
    clock,
    sight,
    notes,
    texts: TEXTS,
    dryPage: options.dry ?? false,
    random: () => `op${String(++marks)}`,
    onSaved: (id) => saved.push(id),
    loaders: {
      begin: (id, pressedAt, p50) => events.push(`begin ${String(id)} ${String(pressedAt)} ${String(p50)}`),
      ready: (id) => events.push(`ready ${String(id)}`),
      failed: (id) => events.push(`failed ${String(id)}`),
    },
    outcomes: {
      settled: (end) => {
        ends.push(end);
        words.settled(end);
      },
      retried: words.retried.bind(words),
    },
    tab: { get: () => options.tab ?? TAB },
  };
  return { clock, sight, notes, events, ends, reads, saved, writing: new CardWriting(deps), book };
}

export const note = (
  id: number,
  kind: 'card' | 'more' | 'links',
  pressedAt: number,
  seenWriting: boolean,
  tab = TAB,
): WritingNote => ({ id, kind, tab, outcome: null, pressedAt, seenWriting, op: `old${String(id)}` });
