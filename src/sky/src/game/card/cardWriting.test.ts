import { describe, expect, it, vi } from 'vitest';
import type { WrittenKnowledge } from '../core/model';
import type { WritingNote } from '../core/ports';
import { fail, ok } from '../core/result';
import { flush } from '../core/testing';
import { rig, script, TAB, TEXTS, view, written } from './cardWritingTesting';

describe('a press that gets an answer', () => {
  it('writes the note before the POST, then finishes with the ring, the buzz, the message and the watch', async () => {
    let noteAtPost: WritingNote | undefined;
    const r = rig({
      writeCard: () => {
        noteAtPost = r.notes.held.get(1);
        return Promise.resolve(written(view(1, 'plain')));
      },
    });
    await r.writing.write(1);
    expect(noteAtPost).toEqual({
      id: 1,
      kind: 'card',
      tab: TAB,
      outcome: null,
      pressedAt: 0,
      seenWriting: false,
      op: 'op1',
    });
    expect(r.notes.held.size).toBe(0);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.events).toEqual(['begin 1 0 8', 'ready 1', 'buzz', 'written 1 star 1']);
    expect(r.saved).toEqual([1]);
  });

  it('«more» says extended', async () => {
    const r = rig({ writeMore: () => Promise.resolve(written(view(1, 'extended'))) });
    await r.writing.more(1);
    expect(r.events).toContain('extended 1 star 1');
    expect(r.saved).toEqual([1]);
  });

  it('shows the writing while the POST is out', () => {
    const r = rig({ writeCard: () => new Promise(() => undefined) });
    void r.writing.write(1);
    expect(r.events[0]).toBe('begin 1 0 8');
    expect(r.writing.writingInput(1)).toEqual({ phase: 'writing', kind: 'card', error: null });
  });

  it('keeps no note on a trial page, and a trial answer does not call the watch', async () => {
    const r = rig({ writeCard: () => Promise.resolve(written(view(1, 'plain'), true)) }, { dry: true });
    const pressing = r.writing.write(1);
    expect(r.notes.held.size).toBe(0);
    await pressing;
    expect(r.saved).toEqual([]);
    expect(r.events).toContain('written 1 star 1');
  });

  it('does not press twice while it writes', async () => {
    let posts = 0;
    const r = rig({
      writeCard: () => {
        posts++;
        return new Promise(() => undefined);
      },
    });
    void r.writing.write(1);
    await r.writing.write(1);
    expect(posts).toBe(1);
  });
});

describe('a press that gets no answer of the service', () => {
  it('409 goes to the search, which finds the card; the note stays until then', async () => {
    const r = rig({
      writeCard: () => Promise.resolve(fail('service', 'пишется', 'card-in-progress', 409)),
      knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'plain'))),
    });
    await r.writing.write(1);
    await flush();
    expect(r.writing.writingInput(1).phase).toBe('writing');
    expect(r.notes.held.get(1)?.seenWriting).toBe(true);
    await r.clock.advance(2_000);
    expect(r.writing.entries.value.size).toBe(0);
    expect(r.notes.held.size).toBe(0);
    expect(r.events).toContain('written 1 star 1');
    expect(r.saved).toEqual([1]);
  });

  it.each([
    ['offline', fail<WrittenKnowledge>('offline', 'нет связи')],
    // A gateway 504 without a body is told «offline» by the api layer.
    ['a gateway 504 without a body', fail<WrittenKnowledge>('offline', 'нет связи', null)],
  ])('%s: search, note kept', async (_name, answer) => {
    const r = rig({
      writeCard: () => Promise.resolve(answer),
      knowledge: script(ok(view(1, 'none', true))),
    });
    await r.writing.write(1);
    await flush();
    expect(r.writing.writingInput(1).phase).toBe('writing');
    expect(r.notes.held.get(1)?.op).toBe('op1');
    expect(r.reads).toEqual([0]);
    expect(r.events).not.toContain('failed 1');
  });

  it('a lost answer: the card is found though the POST was lost', async () => {
    const r = rig({
      writeCard: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'none', true)), ok(view(1, 'plain'))),
    });
    await r.writing.write(1);
    await r.clock.advance(4_000);
    expect(r.events.filter((e) => e.startsWith('written'))).toEqual(['written 1 star 1']);
    expect(r.notes.held.size).toBe(0);
  });
});

describe('errors and «Повторить»', () => {
  it('an error of the service: its text, the note erased, the message; «Повторить» posts again', async () => {
    const r = rig({
      writeCard: script(
        fail<WrittenKnowledge>('service', 'ИИ не ответил', 'ai-timeout', 504),
        written(view(1, 'plain')),
      ),
    });
    await r.writing.write(1);
    expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: 'card', error: 'ИИ не ответил' });
    expect(r.notes.held.size).toBe(0);
    expect(r.events).toContain('failed 1');
    expect(r.events).toContain('notice-failed 1  ИИ не ответил');
    await r.writing.retry(1);
    expect(r.writing.entries.value.size).toBe(0);
    // The failure's line goes when «Повторить» is pressed: it would contradict the card (QA, 15 December).
    expect(r.events).toContain('notice-retried 1');
    expect(r.events.indexOf('notice-retried 1')).toBeLessThan(r.events.indexOf('written 1 star 1'));
    expect(r.events).toContain('written 1 star 1');
  });

  it('«Повторить» of a failed «more» posts «more»', async () => {
    const more = vi.fn(script(fail<WrittenKnowledge>('service', 'не по форме', 'ai-bad-answer', 502)));
    const r = rig({ writeMore: more, writeCard: () => Promise.reject(new Error('wrong')) });
    await r.writing.more(1);
    await r.writing.retry(1);
    expect(more).toHaveBeenCalledTimes(2);
  });

  it('retry with nothing failed does nothing', async () => {
    const r = rig({});
    await r.writing.retry(1);
    expect(r.events).toEqual([]);
  });

  it('a network failure on a trial page: no link, «Повторить», no search, no note', async () => {
    const r = rig({ writeCard: () => Promise.resolve(fail('offline', 'нет связи')) }, { dry: true });
    await r.writing.write(1);
    await r.clock.advance(60_000);
    expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: 'card', error: TEXTS.noLink });
    expect(r.reads).toEqual([]);
    expect(r.notes.held.size).toBe(0);
  });

  it('a «Повторить» whose answer is lost is searched for, like the first press (clarification 6)', async () => {
    const post = script(
      fail<WrittenKnowledge>('service', 'ошибка', 'ai-bad-answer', 502),
      fail<WrittenKnowledge>('offline', 'нет связи'),
    );
    const r = rig({ writeCard: post, knowledge: script(ok(view(1, 'none', true))) });
    await r.writing.write(1);
    await r.writing.retry(1);
    await flush();
    expect(r.writing.writingInput(1)).toEqual({ phase: 'writing', kind: 'card', error: null });
    expect(r.reads.length).toBeGreaterThan(0);
    expect(r.notes.held.get(1)?.op).toBe('op2');
  });
});

describe('two writings at once', () => {
  it('are independent', async () => {
    const r = rig({
      writeCard: (id) =>
        Promise.resolve(
          id === 1 ? written(view(1, 'plain')) : fail('service', 'ошибка', 'ai-bad-answer', 502),
        ),
    });
    await Promise.all([r.writing.write(1), r.writing.write(2)]);
    expect(r.writing.writingInput(1).phase).toBe('none');
    expect(r.writing.writingInput(2)).toEqual({ phase: 'failed', kind: 'card', error: 'ошибка' });
    expect(r.notes.held.size).toBe(0);
  });

  it('each searches on its own', async () => {
    const r = rig({
      writeCard: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: (id) => Promise.resolve(id === 1 ? ok(view(1, 'plain')) : ok(view(2, 'none', true))),
    });
    await Promise.all([r.writing.write(1), r.writing.write(2)]);
    await r.clock.advance(4_000);
    expect(r.writing.writingInput(1).phase).toBe('none');
    expect(r.writing.writingInput(2).phase).toBe('writing');
    expect([...r.notes.held.keys()]).toEqual([2]);
  });
});
