// The wait for the other operation across a reload and between tabs (spec F002 1.2, clarifications 5 and 24;
// review of T21): the note says the press waits, so a reload goes on waiting instead of judging the note by the
// search table, and only the tab that pressed sends again.

import { describe, expect, it } from 'vitest';
import type { KnowledgeView, WrittenKnowledge } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { fail, ok, type Result } from '../core/result';
import { flush } from '../core/testing';
import { linksView, note, rig, script, view } from './cardWritingTesting';

const answer = (v: KnowledgeView): Result<WrittenKnowledge> => ok({ view: v, dry: false, untargeted: 0 });
const busy = (code: string): Result<WrittenKnowledge> => fail('service', 'занято', code, 409);

/** An api whose POST calls are counted. */
function counting(api: Partial<AtlasApi>): { api: Partial<AtlasApi>; calls: string[] } {
  const calls: string[] = [];
  const lost = (): Promise<Result<WrittenKnowledge>> => Promise.resolve(fail('offline', 'нет связи'));
  return {
    calls,
    api: {
      ...api,
      proposeLinks: (id) => {
        calls.push('links');
        return api.proposeLinks?.(id) ?? lost();
      },
      writeCard: (id) => {
        calls.push('card');
        return api.writeCard?.(id) ?? lost();
      },
    },
  };
}

describe('the note of a press that waits for the other operation', () => {
  it('says it waits; the resend drops the mark and starts the ring again', async () => {
    const { api } = counting({
      writeCard: script(busy('links-in-progress'), answer(view(1, 'plain'))),
      knowledge: script(ok(linksView({ writing: true })), ok(linksView())),
    });
    const r = rig(api);
    await r.writing.write(1);
    await flush();
    expect(r.notes.held.get(1)).toMatchObject({ busy: true, seenWriting: true });
    await r.clock.advance(2_000);
    expect(r.events.filter((e) => e.startsWith('begin 1 '))).toEqual(['begin 1 0 8', 'begin 1 2000 8']);
    expect(r.ends).toMatchObject([{ kind: 'card', result: 'ready', own: true }]);
    expect(r.notes.held.size).toBe(0);
  });

  it('after a reload the card press goes on waiting and is sent once, not judged «не написана»', async () => {
    const { api, calls } = counting({
      writeCard: script(answer(view(1, 'plain'))),
      knowledge: script(ok(linksView({ writing: true })), ok(linksView())),
    });
    const r = rig(api);
    r.notes.save({ ...note(1, 'card', 0, true), busy: true });
    r.writing.resume();
    await flush();
    expect(r.writing.writingInput(1)).toEqual({ phase: 'writing', kind: 'card', error: null });
    await r.clock.advance(2_000);
    expect(calls).toEqual(['card']);
    expect(r.ends).toMatchObject([{ kind: 'card', result: 'ready', own: true }]);
  });

  it('after a reload a links press whose other sign was never seen is sent at 10 s, not forgotten', async () => {
    const { api, calls } = counting({
      proposeLinks: script(answer(linksView({ ways: true }))),
      knowledge: script(ok(linksView())),
    });
    const r = rig(api);
    r.notes.save({ ...note(1, 'links', 0, false), busy: true });
    r.writing.resume();
    await r.clock.advance(9_000);
    expect(calls).toEqual([]);
    expect(r.writing.entries.value.get(1)?.phase).toBe('writing');
    await r.clock.advance(1_000);
    expect(calls).toEqual(['links']);
    expect(r.ends).toMatchObject([{ kind: 'links', result: 'ready', own: true }]);
  });

  it('another tab only looks on: no POST, no outcome written into the note', async () => {
    const { api, calls } = counting({
      knowledge: script(ok(linksView({ writing: true })), ok(linksView()), ok(view(1, 'plain'))),
    });
    const r = rig(api, { tab: 'tab2' });
    r.notes.save({ ...note(1, 'card', 0, true, 'tab1'), busy: true });
    r.writing.resume();
    await flush();
    expect(r.writing.entries.value.get(1)?.phase).toBe('writing');
    // The other ends; the owner is hidden and has not sent yet: this tab waits, however long.
    await r.clock.advance(30_000);
    expect(calls).toEqual([]);
    expect(r.ends).toEqual([]);
    expect(r.writing.entries.value.get(1)?.phase).toBe('writing');
    // The owner sends again: this tab searches from that moment and settles the outcome into the note.
    r.notes.update({ ...note(1, 'card', 32_000, false, 'tab1') });
    await r.clock.advance(5_000);
    expect(calls).toEqual([]);
    expect(r.ends).toMatchObject([{ kind: 'card', result: 'ready', own: false }]);
    expect(r.notes.held.get(1)).toMatchObject({ pressedAt: 32_000, outcome: { result: 'ready' } });
  });

  it('another tab lets the press go in silence when the followed note is settled by a third tab', async () => {
    const r = rig({ knowledge: script(ok(linksView({ writing: true })), ok(linksView())) }, { tab: 'tab2' });
    r.notes.save({ ...note(1, 'card', 0, true, 'tab1'), busy: true });
    r.writing.resume();
    await r.clock.advance(2_000);
    r.notes.settle({ ...note(1, 'card', 0, true, 'tab1'), busy: true }, { result: 'ready', at: 2_500 });
    await r.clock.advance(2_000);
    expect(r.ends).toEqual([]);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.events.at(-1)).toBe('failed 1');
  });

  it('an owner that never sends again is taken for closed after 200 s: the press goes, the note stays', async () => {
    const r = rig({ knowledge: script(ok(linksView({ writing: true })), ok(linksView())) }, { tab: 'tab2' });
    r.notes.save({ ...note(1, 'card', 0, true, 'tab1'), busy: true });
    r.writing.resume();
    await r.clock.advance(190_000);
    expect(r.writing.entries.value.get(1)?.phase).toBe('writing');
    await r.clock.advance(20_000);
    expect(r.ends).toEqual([]);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.get(1)).toMatchObject({ busy: true, outcome: null });
  });

  it('a resend seen at the deadline (the tab was hidden across it) is searched for, not let go', async () => {
    const r = rig(
      { knowledge: script(ok(linksView({ writing: true })), ok(linksView()), ok(view(1, 'plain'))) },
      { tab: 'tab2' },
    );
    r.notes.save({ ...note(1, 'card', 0, true, 'tab1'), busy: true });
    r.writing.resume();
    await r.clock.advance(2_000);
    r.sight.set(false);
    await r.clock.advance(250_000);
    r.notes.update({ ...note(1, 'card', 240_000, false, 'tab1') });
    r.sight.set(true);
    await r.clock.advance(5_000);
    expect(r.ends).toMatchObject([{ kind: 'card', result: 'ready', own: false }]);
  });

  it('another tab whose followed note is gone looks once without the note', async () => {
    const r = rig({ knowledge: script(ok(linksView({ writing: true })), ok(linksView())) }, { tab: 'tab2' });
    r.notes.save({ ...note(1, 'card', 0, true, 'tab1'), busy: true });
    r.writing.resume();
    await r.clock.advance(2_000);
    r.notes.remove(1, 'old1');
    await r.clock.advance(14_000);
    expect(r.ends).toEqual([]);
    expect(r.writing.entries.value.size).toBe(0);
  });

  it('a second 409 of either code ends the wait with the service text and «Повторить»', async () => {
    for (const [first, second, press] of [
      ['card-in-progress', 'links-in-progress', 'links'],
      ['links-in-progress', 'card-in-progress', 'card'],
    ] as const) {
      const r = rig({
        proposeLinks: script(busy(first), busy(second)),
        writeCard: script(busy(first), busy(second)),
        knowledge: script(ok(linksView())),
      });
      await (press === 'links' ? r.writing.links(1) : r.writing.write(1));
      await r.clock.advance(10_000);
      expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: press, error: 'занято' });
    }
  });

  it('a snapshot with its own sign does not count as seen while it waits for the other', async () => {
    const r = rig({
      writeCard: script(busy('links-in-progress')),
      knowledge: () => new Promise(() => undefined),
    });
    await r.writing.write(1);
    r.writing.noticed(view(1, 'none', true));
    expect(r.writing.entries.value.get(1)?.seenWriting).toBe(false);
  });
});
