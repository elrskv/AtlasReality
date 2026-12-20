import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { NOTICE_MS, Notices } from './notices';
import type { KnowledgeId } from '../core/model';
import { ManualClock } from '../core/testing';

const TEXTS = {
  written: 'written {name}',
  extended: 'extended {name}',
  failed: 'failed «{name}»: {text}',
  moreFailed: 'more failed {name}: {text}',
};

function setup(merged: Record<number, number> = {}) {
  const clock = new ManualClock();
  const opened = signal<KnowledgeId | null>(null);
  const opens: KnowledgeId[] = [];
  let shown = 0;
  const notices = new Notices({
    clock,
    opened,
    open: (id) => {
      opens.push(id);
      opened.value = id;
    },
    same: (a, b) => (merged[a] ?? a) === (merged[b] ?? b),
    texts: TEXTS,
    beforeShow: () => {
      shown += 1;
    },
  });
  return { clock, opened, opens, notices, shown: () => shown };
}

describe('Notices', () => {
  it('says a card is written with «Читать» when its window is closed, and lets it go after 8 s', async () => {
    const s = setup();
    s.notices.written(7, 'Light');
    expect(s.notices.current.value).toEqual({ id: 7, text: 'written Light', readable: true });
    await s.clock.advance(NOTICE_MS - 1);
    expect(s.notices.current.value).not.toBeNull();
    await s.clock.advance(1);
    expect(s.notices.current.value).toBeNull();
  });

  it('says nothing when the window of that star is open', () => {
    const s = setup();
    s.opened.value = 7;
    s.notices.written(7, 'Light');
    s.notices.extended(7, 'Light');
    expect(s.notices.current.value).toBeNull();
    expect(s.shown()).toBe(0);
  });

  it('knows the open window by the merged number too', () => {
    const s = setup({ 70: 7 });
    s.opened.value = 70;
    s.notices.written(7, 'Light');
    expect(s.notices.current.value).toBeNull();
  });

  it('speaks when the window of another star is open', () => {
    const s = setup();
    s.opened.value = 8;
    s.notices.extended(7, 'Light');
    expect(s.notices.current.value?.text).toBe('extended Light');
  });

  it('«Читать» opens the window and takes the message away', async () => {
    const s = setup();
    s.notices.written(7, 'Light');
    s.notices.read();
    expect(s.opens).toEqual([7]);
    expect(s.notices.current.value).toBeNull();
    // The timer of the old message does not touch a newer one.
    await s.clock.advance(1000);
    s.opened.value = null;
    s.notices.written(8, 'Dark');
    await s.clock.advance(NOTICE_MS - 1000);
    expect(s.notices.current.value?.text).toBe('written Dark');
  });

  it('a failure carries the reason and no «Читать», even when the window is open', () => {
    const s = setup();
    s.opened.value = 7;
    s.notices.failed(7, 'Light', 'the AI is busy');
    expect(s.notices.current.value).toEqual({
      id: 7,
      text: 'failed «Light»: the AI is busy',
      readable: false,
    });
    s.notices.moreFailed(7, 'Light', 'late');
    expect(s.notices.current.value?.text).toBe('more failed Light: late');
    s.notices.read();
    expect(s.opens).toEqual([]);
  });

  it('drops the quoted name when none is known (a writing resumed after a reload, never read)', () => {
    const s = setup();
    s.notices.failed(7, '', 'offline');
    expect(s.notices.current.value?.text).toBe('failed: offline');
  });

  it('a retry takes the failure of that knowledge off the line, and leaves any other message', () => {
    const s = setup();
    s.notices.failed(7, 'Light', 'late');
    s.notices.retried(7);
    expect(s.notices.current.value).toBeNull();
    s.notices.failed(7, 'Light', 'late');
    s.notices.retried(8);
    expect(s.notices.current.value?.id).toBe(7);
    s.notices.written(8, 'Sun');
    s.notices.retried(8);
    expect(s.notices.current.value?.readable).toBe(true);
  });

  it('ends at the name when there is no reason (a search found the writing ended with nothing)', () => {
    const s = setup();
    s.notices.moreFailed(7, 'Light', '');
    expect(s.notices.current.value?.text).toBe('more failed Light');
  });

  it('a new message replaces the old and has its own 8 s', async () => {
    const s = setup();
    s.notices.written(7, 'Light');
    await s.clock.advance(5000);
    s.notices.written(8, 'Dark');
    await s.clock.advance(5000);
    expect(s.notices.current.value?.text).toBe('written Dark');
    await s.clock.advance(3000);
    expect(s.notices.current.value).toBeNull();
    expect(s.shown()).toBe(2);
  });

  it('a name with «$&» is put in as written', () => {
    const s = setup();
    s.notices.written(7, '$& cost');
    expect(s.notices.current.value?.text).toBe('written $& cost');
  });
});
