import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { CardViews } from './cardViews';
import { CardWatch, dueReads } from './cardWatch';
import { rig } from './cardWritingTesting';
import type { CardCheck, KnowledgeId, KnowledgeView } from '../core/model';
import { ok } from '../core/result';
import { cardOf, flush, knowledgeView } from '../core/testing';

const MIN = 60_000;

const withCheck = (id: number, check: CardCheck, extra: Parameters<typeof cardOf>[1] = {}): KnowledgeView =>
  knowledgeView(id, [], cardOf([], { check, ...extra }));

/** A service whose knowledge a test changes, with a log of reads as `id@seconds`. */
function setup(initial: Record<number, KnowledgeView>, options: { dry?: boolean } = {}) {
  const served = new Map<KnowledgeId, KnowledgeView>(Object.entries(initial).map(([k, v]) => [Number(k), v]));
  const log: string[] = [];
  const parked: { id: KnowledgeId; resolve: () => void }[] = [];
  let hold = false;
  let hangWrite = false;
  const world = rig(
    {
      knowledge: (id) => {
        log.push(`${String(id)}@${String(world.clock.time / 1000)}`);
        const view = served.get(id) ?? knowledgeView(id);
        if (!hold) return Promise.resolve(ok(view));
        return new Promise((resolve) => {
          parked.push({
            id,
            resolve: () => {
              resolve(ok(view));
            },
          });
        });
      },
      writeCard: (id) =>
        hangWrite
          ? new Promise(() => undefined)
          : Promise.resolve(ok({ view: served.get(id) ?? knowledgeView(id), dry: options.dry ?? false })),
      writeMore: (id) => Promise.resolve(ok({ view: served.get(id) ?? knowledgeView(id), dry: false })),
    },
    options,
  );
  const current = signal<KnowledgeId | null>(null);
  const opened = signal<KnowledgeId | null>(null);
  const watch = new CardWatch(world.book, world.writing, world.clock, world.sight, current, opened);
  const cardViews = new CardViews(world.book, opened);
  return {
    ...world,
    served,
    log,
    parked,
    current,
    opened,
    watch,
    cardViews,
    hold: (on: boolean) => {
      hold = on;
    },
    hangWrite: (on: boolean) => {
      hangWrite = on;
    },
  };
}

describe('dueReads', () => {
  const item = (check: CardCheck, windowOpen: boolean, lastRead: number) => ({
    id: 1,
    check,
    windowOpen,
    lastRead,
  });

  it('reads a pending check every 5 s and nothing hidden', () => {
    expect(dueReads([item('pending', false, 0)], 4999, true)).toEqual([]);
    expect(dueReads([item('pending', false, 0)], 5000, true)).toEqual([1]);
    expect(dueReads([item('pending', false, 0)], 9999, false)).toEqual([]);
  });

  it('reads deferred and failed every 10 min and only with the window open', () => {
    for (const check of ['deferred', 'failed'] as const) {
      expect(dueReads([item(check, true, 0)], 10 * MIN - 1, true)).toEqual([]);
      expect(dueReads([item(check, true, 0)], 10 * MIN, true)).toEqual([1]);
      expect(dueReads([item(check, false, 0)], 99 * MIN, true)).toEqual([]);
    }
  });

  it('never reads done and none on a schedule', () => {
    for (const check of ['done', 'none'] as const) {
      expect(dueReads([item(check, true, 0)], 99 * MIN, true)).toEqual([]);
    }
  });
});

describe('CardWatch', () => {
  it('reads a pending check every 5 s with no cutoff', async () => {
    const t = setup({ 1: withCheck(1, 'pending') });
    await t.book.knowledge(1);
    t.current.value = 1;
    t.log.length = 0;
    await t.clock.advance(4 * MIN);
    expect(t.log).toHaveLength(48);
    expect(t.log[0]).toBe('1@5');
    expect(t.log[47]).toBe('1@240');
  });

  it('stops when the tab is hidden and gives one read per watched knowledge on return', async () => {
    const t = setup({ 1: withCheck(1, 'pending'), 2: withCheck(2, 'done') });
    await t.book.knowledge(1);
    await t.book.knowledge(2);
    t.current.value = 1;
    t.opened.value = 2;
    await t.clock.advance(1000);
    t.sight.set(false);
    t.log.length = 0;
    await t.clock.advance(MIN);
    expect(t.log).toEqual([]);
    t.sight.set(true);
    await flush();
    expect([...t.log].sort()).toEqual(['1@61', '2@61']);
  });

  it('reads deferred and failed on window open, on return and every 10 min while open', async () => {
    for (const check of ['deferred', 'failed'] as const) {
      const t = setup({ 2: withCheck(2, check) });
      await t.book.knowledge(2);
      t.log.length = 0;
      t.opened.value = 2;
      await flush();
      expect(t.log).toEqual(['2@0']);
      await t.clock.advance(10 * MIN - 1000);
      expect(t.log).toHaveLength(1);
      await t.clock.advance(1000);
      expect(t.log).toHaveLength(2);
      t.sight.set(false);
      t.sight.set(true);
      await flush();
      expect(t.log).toHaveLength(3);
    }
  });

  it('does not poll deferred or failed when no window is open', async () => {
    const t = setup({ 2: withCheck(2, 'deferred') });
    await t.book.knowledge(2);
    t.current.value = 2;
    t.log.length = 0;
    await t.clock.advance(30 * MIN);
    expect(t.log).toEqual([]);
    t.sight.set(false);
    t.sight.set(true);
    await flush();
    expect(t.log).toHaveLength(1);
  });

  it('reads done and none afresh on window open and tab return, with no periodic reads', async () => {
    for (const check of ['done', 'none'] as const) {
      const t = setup({ 3: withCheck(3, check) });
      await t.book.knowledge(3);
      t.log.length = 0;
      t.opened.value = 3;
      await flush();
      expect(t.log).toEqual(['3@0']);
      t.served.set(3, withCheck(3, check, { extended: true }));
      await t.clock.advance(30 * MIN);
      expect(t.log).toHaveLength(1);
      t.sight.set(false);
      t.sight.set(true);
      await flush();
      expect(t.log).toHaveLength(2);
      expect(t.book.peekView(3)?.card?.extended).toBe(true);
    }
  });

  it('reads a written star on kick at once, and the schedule goes on from it', async () => {
    const t = setup({ 4: withCheck(4, 'pending') });
    await t.book.knowledge(4);
    await t.clock.advance(3000);
    t.log.length = 0;
    t.watch.kick(4);
    await flush();
    expect(t.log).toEqual(['4@3']);
    await t.clock.advance(4000);
    expect(t.log).toHaveLength(1);
    await t.clock.advance(1000);
    expect(t.log).toEqual(['4@3', '4@8']);
  });

  it('drops an older answer that arrives after the kick read', async () => {
    const t = setup({ 4: withCheck(4, 'pending') });
    await t.book.knowledge(4);
    t.current.value = 4;
    t.hold(true);
    await t.clock.advance(5000);
    expect(t.parked).toHaveLength(1);
    t.served.set(4, withCheck(4, 'done', { description: 'newer' }));
    t.hold(false);
    t.watch.kick(4);
    await flush();
    expect(t.book.peekView(4)?.card?.description).toBe('newer');
    t.parked[0]?.resolve();
    await flush();
    expect(t.book.peekView(4)?.card?.description).toBe('newer');
  });

  it('reads afresh on return beside a read started before the tab was hidden', async () => {
    const t = setup({ 4: withCheck(4, 'pending') });
    await t.book.knowledge(4);
    t.current.value = 4;
    t.hold(true);
    await t.clock.advance(5000);
    t.sight.set(false);
    t.served.set(4, withCheck(4, 'done', { description: 'newer' }));
    t.hold(false);
    t.sight.set(true);
    await flush();
    expect(t.book.peekView(4)?.card?.description).toBe('newer');
    t.parked[0]?.resolve();
    await flush();
    expect(t.book.peekView(4)?.card?.description).toBe('newer');
  });

  it('keeps a kick in a hidden tab for the return', async () => {
    const t = setup({ 4: withCheck(4, 'pending') });
    await t.book.knowledge(4);
    t.sight.set(false);
    t.log.length = 0;
    t.watch.kick(4);
    await flush();
    expect(t.log).toEqual([]);
    t.sight.set(true);
    await flush();
    expect(t.log).toHaveLength(1);
  });

  it('shows the final check result with its corrections', async () => {
    const t = setup({ 5: withCheck(5, 'pending', { description: 'first' }) });
    await t.book.knowledge(5);
    t.current.value = 5;
    t.served.set(
      5,
      withCheck(5, 'done', { description: 'corrected', corrections: ['one fixed'], links: [] }),
    );
    await t.clock.advance(5000);
    const card = t.book.peekView(5)?.card;
    expect(card).toMatchObject({
      check: 'done',
      description: 'corrected',
      corrections: ['one fixed'],
      links: [],
    });
    t.log.length = 0;
    await t.clock.advance(MIN);
    expect(t.log).toEqual([]);
  });

  it('does not erase the second paragraph of a «more» with a read started before it', async () => {
    const t = setup({ 6: withCheck(6, 'pending', { description: 'one' }) });
    await t.book.knowledge(6);
    t.current.value = 6;
    t.hold(true);
    await t.clock.advance(5000);
    t.hold(false);
    t.served.set(6, withCheck(6, 'pending', { description: 'one\n\ntwo', extended: true }));
    await t.book.writeMore(6);
    expect(t.book.peekView(6)?.card?.description).toBe('one\n\ntwo');
    t.parked[0]?.resolve();
    await flush();
    expect(t.book.peekView(6)?.card?.description).toBe('one\n\ntwo');
  });

  it('does not read a pinned trial knowledge', async () => {
    const t = setup({ 7: withCheck(7, 'pending') }, { dry: true });
    await t.book.writeCard(7);
    expect(t.book.peekView(7)?.trial).toBe('card');
    t.current.value = 7;
    t.opened.value = 7;
    t.log.length = 0;
    await t.clock.advance(MIN);
    t.sight.set(false);
    t.sight.set(true);
    await flush();
    expect(t.log).toEqual([]);
  });

  it('does not read a knowledge whose search is in progress', async () => {
    const t = setup({ 8: withCheck(8, 'pending') });
    await t.book.knowledge(8);
    t.current.value = 8;
    // A press whose answer never comes leaves the writing in progress (and no search reads).
    t.hangWrite(true);
    void t.writing.write(8);
    await flush();
    t.log.length = 0;
    expect(t.writing.entries.value.get(8)?.phase).toBe('writing');
    await t.clock.advance(20_000);
    expect(t.log.filter((entry) => entry.startsWith('8@'))).toEqual([]);
  });

  it('hands a foreign writing seen in a read to the writing', async () => {
    const t = setup({ 9: { ...withCheck(9, 'pending'), cardWriting: true, card: null } });
    t.current.value = 9;
    await t.book.knowledge(9);
    expect(t.writing.entries.value.get(9)).toMatchObject({ kind: 'card', phase: 'writing' });
  });

  it('sends one read for one open', async () => {
    const t = setup({ 3: withCheck(3, 'done') });
    await t.book.knowledge(3);
    t.log.length = 0;
    t.opened.value = 3;
    await t.clock.advance(2000);
    expect(t.log).toHaveLength(1);
  });

  it('stops when disposed', async () => {
    const t = setup({ 1: withCheck(1, 'pending') });
    await t.book.knowledge(1);
    t.current.value = 1;
    t.watch.dispose();
    t.log.length = 0;
    await t.clock.advance(MIN);
    expect(t.log).toEqual([]);
  });
});
