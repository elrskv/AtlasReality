import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WrittenKnowledge } from '../core/model';
import { fail, ok } from '../core/result';
import { flush } from '../core/testing';
import { note, rig, script, TEXTS, view, type Rig } from './cardWritingTesting';

afterEach(() => vi.unstubAllGlobals());

describe('the search ends', () => {
  const lost = { writeCard: () => Promise.resolve(fail<WrittenKnowledge>('offline', 'нет связи')) };

  it('seen writing, then nothing: «не написана», «Повторить», the note erased', async () => {
    const r = rig({ ...lost, knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'none'))) });
    await r.writing.write(1);
    await r.clock.advance(2_000);
    expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: 'card', error: TEXTS.notWritten });
    // The message gives no reason: the locale's words would only repeat it.
    expect(r.events).toContain('notice-failed 1 star 1 ');
    expect(r.notes.held.size).toBe(0);
  });

  it('never seen writing: waits 10 s, then forgets in silence', async () => {
    const r = rig({ ...lost, knowledge: script(ok(view(1, 'none'))) });
    await r.writing.write(1);
    await r.clock.advance(8_000);
    expect(r.writing.writingInput(1).phase).toBe('writing');
    await r.clock.advance(2_000);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
    expect(r.events.filter((e) => e.includes('notice') || e.startsWith('written'))).toEqual([]);
    expect(r.events).toContain('failed 1');
  });

  it('404 of the service: the knowledge is gone, in silence, the note erased', async () => {
    const r = rig({ ...lost, knowledge: script(fail('service', 'нет знания', 'not-found', 404)) });
    await r.writing.write(1);
    await flush();
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
    expect(r.events.some((e) => e.includes('notice'))).toBe(false);
  });

  it('404 without a service body: look again', async () => {
    const r = rig({
      ...lost,
      knowledge: script(fail('service', 'x', null, 404), fail('offline', 'нет'), ok(view(1, 'plain'))),
    });
    await r.writing.write(1);
    await r.clock.advance(4_000);
    expect(r.reads).toEqual([0, 2_000, 4_000]);
    expect(r.events).toContain('written 1 star 1');
  });

  it('«more»: not extended after seen writing is «не дописана»; the card stays as it was', async () => {
    const r = rig({
      writeMore: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: script(ok(view(1, 'plain', true)), ok(view(1, 'plain'))),
    });
    await r.writing.more(1);
    await r.clock.advance(2_000);
    expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: 'more', error: TEXTS.notExtended });
    expect(r.events).toContain('notice-more-failed 1 star 1 ');
  });
});

describe('the schedule of the search', () => {
  const lostWriting = (): Rig =>
    rig({
      writeCard: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: script(ok(view(1, 'none', true))),
    });

  it('reads at once, every 2 s for the first 200 s, then every 5 s', async () => {
    const r = lostWriting();
    await r.writing.write(1);
    await r.clock.advance(10_000);
    expect(r.reads).toEqual([0, 2_000, 4_000, 6_000, 8_000, 10_000]);
    await r.clock.advance(190_000);
    expect(r.reads).toHaveLength(101);
    await r.clock.advance(10_000);
    expect(r.reads.slice(101)).toEqual([205_000, 210_000]);
  });

  it('asks nothing while the page is hidden; on return after 200 s, exactly one read at once', async () => {
    const r = lostWriting();
    await r.writing.write(1);
    await r.clock.advance(10_000);
    r.sight.set(false);
    const before = r.reads.length;
    await r.clock.advance(240_000);
    expect(r.reads).toHaveLength(before);
    r.sight.set(true);
    await flush();
    expect(r.reads).toHaveLength(before + 1);
    expect(r.reads.at(-1)).toBe(250_000);
    await r.clock.advance(4_000);
    expect(r.reads).toHaveLength(before + 1);
    await r.clock.advance(1_000);
    expect(r.reads).toHaveLength(before + 2);
  });

  it('a return before the rest is over reads at once and the rest does not read again', async () => {
    const r = lostWriting();
    await r.writing.write(1);
    await r.clock.advance(1_000);
    r.sight.set(false);
    await r.clock.advance(500);
    r.sight.set(true);
    await flush();
    expect(r.reads).toEqual([0, 1_500]);
    await r.clock.advance(600);
    expect(r.reads).toEqual([0, 1_500]);
  });

  it('works with no frame at all', async () => {
    vi.stubGlobal('requestAnimationFrame', () => {
      throw new Error('a frame was asked for');
    });
    const r = rig({
      writeCard: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'plain'))),
    });
    await r.writing.write(1);
    await r.clock.advance(2_000);
    expect(r.events).toContain('written 1 star 1');
  });

  it('stops reading when the writing has ended', async () => {
    const r = rig({
      writeCard: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: script(ok(view(1, 'plain'))),
    });
    await r.writing.write(1);
    await r.clock.advance(60_000);
    expect(r.reads).toEqual([0]);
  });
});

describe('resume', () => {
  it('reads at once for every note and finishes by the table', async () => {
    const r = rig({
      knowledge: (id) =>
        Promise.resolve(
          id === 1 ? ok(view(1, 'plain')) : id === 2 ? ok(view(2, 'none')) : ok(view(3, 'none', true)),
        ),
    });
    r.notes.save(note(1, 'card', 0, false));
    r.notes.save(note(2, 'card', 0, true));
    r.notes.save(note(3, 'card', 0, false));
    r.writing.resume();
    await flush();
    expect(r.events).toContain('begin 1 0 8');
    expect(r.events).toContain('written 1 star 1');
    expect(r.writing.writingInput(1).phase).toBe('none');
    expect(r.writing.writingInput(2)).toEqual({ phase: 'failed', kind: 'card', error: TEXTS.notWritten });
    expect(r.writing.writingInput(3).phase).toBe('writing');
    expect(r.notes.held.get(3)?.seenWriting).toBe(true);
    expect([...r.notes.held.keys()]).toEqual([3]);
  });

  it('forgets an old note whose press never reached the service, in silence', async () => {
    const r = rig({ knowledge: () => Promise.resolve(ok(view(1, 'none'))) });
    r.clock.time = 60_000;
    r.notes.save(note(1, 'card', 30_000, false));
    r.writing.resume();
    await flush();
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
    expect(r.events.some((e) => e.includes('notice') || e.startsWith('written'))).toBe(false);
  });

  it('a note of «more» is done only when the card is extended', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'plain', true)), ok(view(1, 'extended'))) });
    r.notes.save(note(1, 'more', 0, true));
    r.writing.resume();
    await flush();
    expect(r.writing.writingInput(1)).toEqual({ phase: 'writing', kind: 'more', error: null });
    await r.clock.advance(2_000);
    expect(r.events).toContain('extended 1 star 1');
  });

  it('does not read while the page is hidden; reads on return', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'none', true))) });
    r.sight.set(false);
    r.notes.save(note(1, 'card', 0, true));
    r.writing.resume();
    await flush();
    expect(r.reads).toEqual([]);
    r.sight.set(true);
    await flush();
    expect(r.reads).toHaveLength(1);
  });
});

describe('a foreign writing', () => {
  it('no card: kind «card», waiting with no note; the card ends it', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'plain'))) });
    r.clock.time = 5_000;
    r.writing.noticed(view(1, 'none', true));
    expect(r.writing.writingInput(1)).toEqual({ phase: 'writing', kind: 'card', error: null });
    expect(r.writing.entries.value.get(1)?.pressedAt).toBe(5_000);
    expect(r.notes.held.size).toBe(0);
    await r.clock.advance(4_000);
    expect(r.events).toContain('written 1 star 1');
    expect(r.writing.entries.value.size).toBe(0);
  });

  it('a card not extended: kind «more»; success says extended', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'plain', true)), ok(view(1, 'extended'))) });
    r.writing.noticed(view(1, 'plain', true));
    expect(r.writing.writingInput(1).kind).toBe('more');
    await r.clock.advance(4_000);
    expect(r.events).toContain('extended 1 star 1');
  });

  it('a foreign «more» that ends with nothing fails with «не дописана»', async () => {
    const r = rig({ knowledge: script(ok(view(1, 'plain', true)), ok(view(1, 'plain'))) });
    r.writing.noticed(view(1, 'plain', true));
    await r.clock.advance(4_000);
    expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: 'more', error: TEXTS.notExtended });
    expect(r.events).toContain('notice-more-failed 1 star 1 ');
  });

  it('ignores a view that does not write, one already written here, and an extended card', () => {
    const r = rig({ writeCard: () => new Promise(() => undefined), knowledge: script(ok(view(1, 'none'))) });
    r.writing.noticed(view(1, 'none'));
    r.writing.noticed(view(1, 'extended', true));
    expect(r.writing.entries.value.size).toBe(0);
    void r.writing.write(1);
    r.writing.noticed(view(1, 'none', true));
    expect(r.events.filter((e) => e.startsWith('begin'))).toHaveLength(1);
  });

  it('takes over from a local failure when a writing begins elsewhere', async () => {
    const r = rig({
      writeCard: () => Promise.resolve(fail('service', 'ошибка', 'ai-bad-answer', 502)),
      knowledge: script(ok(view(1, 'none', true))),
    });
    await r.writing.write(1);
    expect(r.writing.writingInput(1).phase).toBe('failed');
    r.writing.noticed(view(1, 'none', true));
    expect(r.writing.writingInput(1)).toEqual({ phase: 'writing', kind: 'card', error: null });
  });
});
