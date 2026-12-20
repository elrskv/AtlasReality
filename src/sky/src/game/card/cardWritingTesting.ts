// Shared ground for the tests of the writing state machine. Only tests import this module.

import { CardWriting, type CardWritingDeps } from './cardWriting';
import { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeView, WrittenKnowledge } from '../core/model';
import type { AtlasApi, OutcomeSink, WritingNote } from '../core/ports';
import { ok, type Result } from '../core/result';
import { cardOf, FakeSight, knowledgeView, ManualClock, MemoryNotes, stubApi } from '../core/testing';

export const TEXTS = { noLink: 'no link', notWritten: 'not written', notExtended: 'not extended' };

/** Knowledge `id` with no card, a saved card, or an extended one; `writing`: a card is being written. */
export const view = (id: number, card: 'none' | 'plain' | 'extended', writing = false): KnowledgeView => ({
  ...knowledgeView(id, [], card === 'none' ? null : cardOf([], { extended: card === 'extended' })),
  cardWriting: writing,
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
  /** The time of every read of a knowledge. */
  readonly reads: number[];
  /** The knowledge handed to the watch. */
  readonly saved: number[];
  readonly writing: CardWriting;
  readonly book: KnowledgeBook;
}

export function rig(api: Partial<AtlasApi>, options: { dry?: boolean } = {}): Rig {
  const clock = new ManualClock();
  const sight = new FakeSight();
  const notes = new MemoryNotes();
  const events: string[] = [];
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
    outcomes: recordOutcomes(events),
  };
  return { clock, sight, notes, events, reads, saved, writing: new CardWriting(deps), book };
}

export const note = (
  id: number,
  kind: 'card' | 'more',
  pressedAt: number,
  seenWriting: boolean,
): WritingNote => ({ id, kind, tab: '', outcome: null, pressedAt, seenWriting, op: `old${String(id)}` });
