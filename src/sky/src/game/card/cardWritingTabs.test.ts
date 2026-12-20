// The writing machine and the tabs of one browser (spec F002 1.2.1, clarification 22; plan F002 1.2, decision 5):
// the tab that pressed owns the outcome and erases the note; another tab looks, speaks in the line and settles
// the outcome into the note; a note with an outcome is dead for other tabs.

import { describe, expect, it } from 'vitest';
import type { KnowledgeView, WrittenKnowledge } from '../core/model';
import { fail, ok, type Result } from '../core/result';
import { flush, ManualClock, MemoryNotes } from '../core/testing';
import { note, rig, script, TAB, view, written } from './cardWritingTesting';

const ownOf = (r: { ends: readonly { own: boolean }[] }) => r.ends.map((end) => end.own);

describe('the tab in the note', () => {
  it('a press notes this tab; its own end is «own» and erases the note', async () => {
    const r = rig({ writeCard: () => Promise.resolve(written(view(1, 'plain'))) });
    const pressed = r.writing.write(1);
    expect(r.notes.held.get(1)).toMatchObject({ tab: TAB, outcome: null });
    await pressed;
    expect(ownOf(r)).toEqual([true]);
    expect(r.notes.held.size).toBe(0);
  });

  it('12e: after a reload this tab finds its note, the card is found, the end is «own»', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'plain'))) });
    r.notes.save(note(1, 'card', 0, true));
    r.writing.resume();
    await flush();
    expect(r.ends).toMatchObject([{ id: 1, result: 'ready', own: true }]);
    expect(r.notes.held.size).toBe(0);
  });

  it("another tab's note: looked for, told as not «own», the outcome settled into the note and kept", async () => {
    const r = rig({ knowledge: script(ok(view(1, 'plain'))) });
    r.clock.time = 3_000;
    r.notes.save(note(1, 'card', 0, true, 'tab2'));
    r.writing.resume();
    await flush();
    expect(ownOf(r)).toEqual([false]);
    expect(r.notes.held.get(1)?.outcome).toEqual({ result: 'ready', at: 3_000 });
  });

  it("another tab's note that never reached the service: forgotten in silence, settled, kept", async () => {
    const r = rig({ knowledge: script(ok(view(1, 'none'))) });
    r.notes.save(note(1, 'card', 0, false, 'tab2'));
    r.writing.resume();
    await r.clock.advance(12_000);
    expect(r.ends).toEqual([]);
    expect(r.notes.held.get(1)?.outcome?.result).toBe('forgotten');
  });

  it("another tab's note of a knowledge the service no longer has: erased", async () => {
    const gone: Result<KnowledgeView> = fail('service', 'нет', 'not-found', 404);
    const r = rig({ knowledge: script(gone) });
    r.notes.save(note(1, 'card', 0, true, 'tab2'));
    r.writing.resume();
    await flush();
    expect(r.notes.held.size).toBe(0);
  });

  it('a note with an outcome is dead for another tab: no read, no wait', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'none', true))) });
    r.notes.save({ ...note(1, 'card', 0, true, 'tab2'), outcome: { result: 'ready', at: 1 } });
    r.writing.resume();
    await flush();
    expect(r.reads).toEqual([]);
    expect(r.writing.entries.value.size).toBe(0);
  });

  it("an outcome another tab wrote into this tab's note only lifts the wait of 10 s", async () => {
    const r = rig({ knowledge: script(ok(view(1, 'none'))) });
    r.clock.time = 1_000;
    r.notes.save({ ...note(1, 'card', 0, false), outcome: { result: 'forgotten', at: 900 } });
    r.writing.resume();
    await flush();
    // One read, and the press is forgotten at once: the other tab saw it end.
    expect(r.reads).toEqual([1_000]);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
  });

  it('a rewrite of a note keeps the outcome another tab wrote: the note stays dead for the others', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'none', true))) });
    r.clock.time = 1_000;
    const outcome = { result: 'forgotten', at: 900 } as const;
    r.notes.save({ ...note(1, 'card', 0, false), outcome });
    r.writing.resume();
    await flush();
    expect(r.notes.held.get(1)).toMatchObject({ seenWriting: true, outcome });
  });

  it('a writing of another device is not «own»', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'plain'))) });
    r.writing.noticed(view(1, 'none', true));
    await r.clock.advance(2_000);
    expect(ownOf(r)).toEqual([false]);
  });
});

describe('12h: two tabs of one browser', () => {
  it('the window opens in the tab that pressed; the other speaks in the line', async () => {
    let answer: (value: Result<WrittenKnowledge>) => void = () => undefined;
    const clock = new ManualClock();
    const notes = new MemoryNotes();
    const first = rig(
      { writeCard: () => new Promise((resolve) => (answer = resolve)) },
      { clock, notes, tab: 'A' },
    );
    const second = rig(
      { knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'plain'))) },
      { clock, notes, tab: 'B' },
    );
    const pressed = first.writing.write(1);
    second.writing.resume();
    await clock.advance(3_000);
    expect(ownOf(second)).toEqual([false]);
    answer(written(view(1, 'plain')));
    await pressed;
    expect(ownOf(first)).toEqual([true]);
    expect(notes.held.size).toBe(0);
  });

  it('the pressing tab reloaded and hidden, the other learns first: the window opens on return to the first', async () => {
    const clock = new ManualClock();
    const notes = new MemoryNotes();
    const lost = { writeCard: () => Promise.resolve(fail<WrittenKnowledge>('offline', 'нет связи')) };
    const first = rig({ ...lost, knowledge: script(ok(view(1, 'none', true))) }, { clock, notes, tab: 'A' });
    await first.writing.write(1);
    const reloaded = rig({ knowledge: script(ok(view(1, 'plain'))) }, { clock, notes, tab: 'A' });
    reloaded.sight.set(false);
    reloaded.writing.resume();
    const second = rig({ knowledge: script(ok(view(1, 'plain'))) }, { clock, notes, tab: 'B' });
    second.writing.resume();
    await clock.advance(1_000);
    expect(ownOf(second)).toEqual([false]);
    expect(notes.held.get(1)?.outcome?.result).toBe('ready');
    reloaded.sight.set(true);
    await flush();
    expect(ownOf(reloaded)).toEqual([true]);
    expect(notes.held.size).toBe(0);
  });
});
