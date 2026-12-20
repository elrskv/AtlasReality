import { describe, expect, it } from 'vitest';
import type { KnowledgeView, WrittenKnowledge } from '../core/model';
import { fail, ok, type Result } from '../core/result';
import { flush } from '../core/testing';
import { rig, script, TAB, TEXTS, view } from './cardWritingTesting';

/** A call that answers when the test says so. */
function pending<T>(): { call: () => Promise<Result<T>>; answer: (result: Result<T>) => void } {
  let answer: (result: Result<T>) => void = () => undefined;
  const promise = new Promise<Result<T>>((resolve) => {
    answer = resolve;
  });
  return {
    call: () => promise,
    answer: (result) => {
      answer(result);
    },
  };
}

describe('review of T04', () => {
  it('1: a writing seen while the POST is out is a writing seen: the later «nothing» is «не написана»', async () => {
    const post = pending<WrittenKnowledge>();
    const r = rig({ writeCard: post.call, knowledge: script(ok(view(1, 'none'))) });
    const pressing = r.writing.write(1);
    r.writing.noticed(view(1, 'none', true));
    expect(r.writing.entries.value.get(1)?.seenWriting).toBe(true);
    expect(r.notes.held.get(1)?.seenWriting).toBe(true);
    expect(r.events.filter((e) => e.startsWith('begin'))).toHaveLength(1);
    post.answer(fail('offline', 'нет связи'));
    await pressing;
    await flush();
    expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: 'card', error: TEXTS.notWritten });
    expect(r.notes.held.size).toBe(0);
  });

  it('2: a failed «Повторить» keeps its note; a writing seen then carries on under the same note', async () => {
    const post = script(
      fail<WrittenKnowledge>('service', 'ошибка', 'ai-bad-answer', 502),
      fail<WrittenKnowledge>('offline', 'нет связи'),
    );
    const r = rig({ writeCard: post, knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'plain'))) });
    await r.writing.write(1);
    r.clock.time = 3_000;
    await r.writing.retry(1);
    expect(r.writing.writingInput(1).phase).toBe('failed');
    r.clock.time = 5_000;
    r.writing.noticed(view(1, 'none', true));
    expect(r.writing.writingInput(1)).toEqual({ phase: 'writing', kind: 'card', error: null });
    expect(r.writing.entries.value.get(1)?.pressedAt).toBe(3_000);
    // A reload now would find the same press.
    expect(r.notes.load()).toEqual([
      { id: 1, kind: 'card', tab: TAB, outcome: null, pressedAt: 3_000, seenWriting: true, op: 'op2' },
    ]);
    await r.clock.advance(2_000);
    expect(r.notes.held.size).toBe(1);
    await r.clock.advance(2_000);
    expect(r.events).toContain('written 1 star 1');
    expect(r.notes.held.size).toBe(0);
    expect(r.writing.entries.value.size).toBe(0);
  });

  it('2: the resumed search ends «не написана» by the table and only then erases the note', async () => {
    const post = script(
      fail<WrittenKnowledge>('service', 'ошибка', 'ai-bad-answer', 502),
      fail<WrittenKnowledge>('offline', 'нет связи'),
    );
    const r = rig({ writeCard: post, knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'none'))) });
    await r.writing.write(1);
    await r.writing.retry(1);
    r.writing.noticed(view(1, 'none', true));
    expect(r.notes.held.size).toBe(1);
    await r.clock.advance(4_000);
    expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: 'card', error: TEXTS.notWritten });
    expect(r.notes.held.size).toBe(0);
  });

  it('3: a 500 with no code of the service on the POST is searched for, the note kept', async () => {
    const r = rig({
      writeCard: () => Promise.resolve(fail('service', 'ошибка прокси', null, 500)),
      knowledge: script(ok(view(1, 'none', true)), ok(view(1, 'plain'))),
    });
    await r.writing.write(1);
    await flush();
    expect(r.writing.writingInput(1).phase).toBe('writing');
    expect(r.notes.held.get(1)?.seenWriting).toBe(true);
    await r.clock.advance(2_000);
    expect(r.events).toContain('written 1 star 1');
    expect(r.notes.held.size).toBe(0);
  });

  it('3: a refusal with a code of the service is final: failed, the note erased', async () => {
    const r = rig({ writeCard: () => Promise.resolve(fail('service', 'ошибка', 'internal', 500)) });
    await r.writing.write(1);
    expect(r.writing.writingInput(1)).toEqual({ phase: 'failed', kind: 'card', error: 'ошибка' });
    expect(r.notes.held.size).toBe(0);
    expect(r.reads).toEqual([]);
  });

  it('4: the knowledge comes under another number: one search, one end, one buzz, one watch', async () => {
    const merged: KnowledgeView[] = [view(2, 'none', true), view(2, 'plain')];
    let at = 0;
    const r = rig({
      writeCard: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: () => Promise.resolve(ok(merged[Math.min(at++, 1)] ?? view(2, 'plain'))),
    });
    await r.writing.write(1);
    await flush();
    expect(r.book.canonicalId(1)).toBe(2);
    r.writing.noticed(view(2, 'none', true));
    expect(r.events.filter((e) => e.startsWith('begin'))).toHaveLength(1);
    expect(r.writing.entries.value.size).toBe(1);
    // The window of the knowledge asks by its own number and still sees the writing pressed under 1.
    expect(r.writing.writingInput(2).phase).toBe('writing');
    expect([r.writing.keyOf(2), r.writing.keyOf(1), r.writing.keyOf(7)]).toEqual([1, 1, 7]);
    await r.clock.advance(6_000);
    expect(r.events.filter((e) => e === 'buzz')).toHaveLength(1);
    expect(r.events.filter((e) => e.startsWith('written'))).toHaveLength(1);
    expect(r.saved).toEqual([1]);
    expect(r.notes.held.size).toBe(0);
    expect(r.writing.entries.value.size).toBe(0);
  });

  it('5: a return to the page during a read in flight brings one fresh read right after it', async () => {
    const first = pending<KnowledgeView>();
    let calls = 0;
    const r = rig({
      writeCard: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: () => (calls++ === 0 ? first.call() : Promise.resolve(ok(view(1, 'none', true)))),
    });
    await r.writing.write(1);
    await flush();
    expect(r.reads).toEqual([0]);
    r.sight.set(false);
    r.sight.set(true);
    await r.clock.advance(100);
    first.answer(ok(view(1, 'none', true)));
    await flush();
    expect(r.reads).toEqual([0, 100]);
    await r.clock.advance(1_000);
    expect(r.reads).toEqual([0, 100]);
    await r.clock.advance(1_000);
    expect(r.reads).toEqual([0, 100, 2_100]);
  });

  it('5: with no return the next read waits its pause as before', async () => {
    const r = rig({
      writeCard: () => Promise.resolve(fail('offline', 'нет связи')),
      knowledge: script(ok(view(1, 'none', true))),
    });
    await r.writing.write(1);
    await r.clock.advance(1_000);
    expect(r.reads).toEqual([0]);
    await r.clock.advance(1_000);
    expect(r.reads).toEqual([0, 2_000]);
  });
});
