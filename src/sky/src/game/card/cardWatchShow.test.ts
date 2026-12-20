// The watch over the knowledge of a links show, and links being written as a pending check (criterion 13e).
// Built over its own small ground: the watch needs only the book, the clock and the writing's table.

import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { CardWatch } from './cardWatch';
import type { CardWriting } from './cardWriting';
import { KnowledgeBook } from './knowledgeBook';
import type { CardCheck, KnowledgeId, KnowledgeView } from '../core/model';
import { ok } from '../core/result';
import { cardOf, FakeSight, knowledgeView, ManualClock, stubApi } from '../core/testing';

function setup(served: Record<number, KnowledgeView>) {
  const clock = new ManualClock();
  const sight = new FakeSight();
  const log: string[] = [];
  const book = new KnowledgeBook(
    stubApi({
      knowledge: (id) => {
        log.push(`${String(id)}@${String(clock.time / 1000)}`);
        return Promise.resolve(ok(served[id] ?? knowledgeView(id)));
      },
    }),
  );
  const writing: Pick<CardWriting, 'entries' | 'noticed'> = {
    entries: signal(new Map()),
    noticed: () => undefined,
  };
  const current = signal<KnowledgeId | null>(null);
  const shown = signal<KnowledgeId | null>(null);
  const watch = new CardWatch(book, writing, clock, sight, current, signal<KnowledgeId | null>(null), shown);
  return { clock, book, log, current, shown, watch };
}

const withCheck = (id: number, check: CardCheck): KnowledgeView =>
  knowledgeView(id, [], cardOf([], { check }));

describe('CardWatch and the show', () => {
  it('13e: the knowledge of a show is read once when it begins, whatever its check', async () => {
    const t = setup({ 2: withCheck(2, 'failed') });
    await t.book.knowledge(2);
    t.log.length = 0;
    t.shown.value = 2;
    await t.clock.advance(2000);
    expect(t.log).toEqual(['2@0']);
    t.watch.dispose();
  });

  it('13e: a show watches its knowledge while links are being written, every 5 s', async () => {
    const t = setup({ 2: { ...knowledgeView(2), linksWriting: true } });
    await t.book.knowledge(2);
    t.shown.value = 2;
    await t.clock.advance(1000);
    t.log.length = 0;
    await t.clock.advance(60_000);
    expect(t.log).toHaveLength(12);
    t.watch.dispose();
  });

  it('13e: links being written are a pending check for the current star too', async () => {
    const t = setup({ 1: { ...knowledgeView(1), linksWriting: true } });
    await t.book.knowledge(1);
    t.current.value = 1;
    t.log.length = 0;
    await t.clock.advance(11_000);
    expect(t.log).toEqual(['1@5', '1@10']);
    t.watch.dispose();
  });

  it('13e: a knowledge not shown and not current is not read', async () => {
    const t = setup({ 3: { ...knowledgeView(3), linksWriting: true } });
    await t.book.knowledge(3);
    t.log.length = 0;
    await t.clock.advance(30_000);
    expect(t.log).toEqual([]);
    t.watch.dispose();
  });
});
