import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { NOTICE_MS, Notices } from './notices';
import type { KnowledgeId } from '../core/model';
import type { WritingEnd } from '../core/ports';
import { ManualClock } from '../core/testing';

const TEXTS = {
  written: 'written {name}',
  extended: 'extended {name}',
  failed: 'failed «{name}»: {text}',
  moreFailed: 'more failed {name}: {text}',
  linksFound: 'links of «{name}» found',
  linksFailed: 'links of «{name}» not found: {text}',
  linksOnlyNew: 'trial: links only to new knowledge',
};

const end = (
  id: number,
  kind: WritingEnd['kind'],
  result: WritingEnd['result'],
  name = 'Light',
  reason = '',
): WritingEnd => ({ id, kind, result, own: true, name, reason });

function setup(merged: Record<number, number> = {}) {
  const clock = new ManualClock();
  const blocked = signal(false);
  const opens: KnowledgeId[] = [];
  const shows: KnowledgeId[] = [];
  let lines = 0;
  const notices = new Notices({
    clock,
    blocked,
    open: (id) => opens.push(id),
    show: (id) => shows.push(id),
    same: (a, b) => (merged[a] ?? a) === (merged[b] ?? b),
    texts: TEXTS,
    beforeShow: () => {
      lines += 1;
    },
  });
  return { clock, blocked, opens, shows, notices, lines: () => lines };
}

describe('Notices', () => {
  it('says a card is written with «Читать», and lets it go after 8 s', async () => {
    const s = setup();
    s.notices.say(end(7, 'card', 'ready'));
    expect(s.notices.current.value).toEqual({ id: 7, text: 'written Light', action: 'read' });
    await s.clock.advance(NOTICE_MS - 1);
    expect(s.notices.current.value).not.toBeNull();
    await s.clock.advance(1);
    expect(s.notices.current.value).toBeNull();
  });

  it('gives each end its words and its button', () => {
    const s = setup();
    s.notices.say(end(7, 'more', 'ready'));
    expect(s.notices.current.value).toEqual({ id: 7, text: 'extended Light', action: 'read' });
    s.notices.say(end(7, 'card', 'failed', 'Light', 'the AI is busy'));
    expect(s.notices.current.value).toEqual({
      id: 7,
      text: 'failed «Light»: the AI is busy',
      action: 'open',
    });
    s.notices.say(end(7, 'more', 'failed', 'Light', 'late'));
    expect(s.notices.current.value).toEqual({ id: 7, text: 'more failed Light: late', action: 'open' });
    s.notices.say(end(7, 'links', 'ready'));
    expect(s.notices.current.value).toEqual({ id: 7, text: 'links of «Light» found', action: 'show' });
    s.notices.say(end(7, 'links', 'failed', 'Light', 'late'));
    expect(s.notices.current.value).toEqual({
      id: 7,
      text: 'links of «Light» not found: late',
      action: 'open',
    });
  });

  it.each([
    ['read', end(7, 'card', 'ready'), 'opens'],
    ['open', end(7, 'card', 'failed', 'Light', 'x'), 'opens'],
    ['show', end(7, 'links', 'ready'), 'shows'],
  ] as const)('«%s» does its deed and takes the message away', async (_, said, where) => {
    const s = setup();
    s.notices.say(said);
    s.notices.act();
    expect(s[where]).toEqual([7]);
    expect(s.notices.current.value).toBeNull();
    // The timer of the old message does not touch a newer one.
    await s.clock.advance(1000);
    s.notices.say(end(8, 'card', 'ready', 'Dark'));
    await s.clock.advance(NOTICE_MS - 1000);
    expect(s.notices.current.value?.text).toBe('written Dark');
  });

  it('12g: while blocked the button does not act and the 8 s stand still, then run on', async () => {
    const s = setup();
    s.blocked.value = true;
    s.notices.say(end(7, 'card', 'ready'));
    await s.clock.advance(20_000);
    s.notices.act();
    expect(s.opens).toEqual([]);
    expect(s.notices.current.value?.id).toBe(7);
    s.blocked.value = false;
    await s.clock.advance(NOTICE_MS - 1);
    expect(s.notices.current.value?.id).toBe(7);
    s.notices.act();
    expect(s.opens).toEqual([7]);
  });

  it('a block in the middle pauses the count, it does not begin it again', async () => {
    const s = setup();
    s.notices.say(end(7, 'card', 'ready'));
    await s.clock.advance(3000);
    s.blocked.value = true;
    await s.clock.advance(10_000);
    s.blocked.value = false;
    await s.clock.advance(NOTICE_MS - 3000 - 1);
    expect(s.notices.current.value).not.toBeNull();
    await s.clock.advance(1);
    expect(s.notices.current.value).toBeNull();
  });

  it('drops the quoted name when none is known (a writing resumed after a reload, never read)', () => {
    const s = setup();
    s.notices.say(end(7, 'card', 'failed', '', 'offline'));
    expect(s.notices.current.value?.text).toBe('failed: offline');
  });

  it('a retry takes the failure of that knowledge off the line, and leaves any other message', () => {
    const s = setup({ 70: 7 });
    s.notices.say(end(7, 'card', 'failed', 'Light', 'late'));
    s.notices.retried(70);
    expect(s.notices.current.value).toBeNull();
    s.notices.say(end(7, 'card', 'failed', 'Light', 'late'));
    s.notices.retried(8);
    expect(s.notices.current.value?.id).toBe(7);
    s.notices.say(end(8, 'card', 'ready', 'Sun'));
    s.notices.retried(8);
    expect(s.notices.current.value?.action).toBe('read');
  });

  it('ends at the name when there is no reason (a search found the writing ended with nothing)', () => {
    const s = setup();
    s.notices.say(end(7, 'more', 'failed', 'Light', ''));
    expect(s.notices.current.value?.text).toBe('more failed Light');
  });

  it('a new message replaces the old and has its own 8 s', async () => {
    const s = setup();
    s.notices.say(end(7, 'card', 'ready'));
    await s.clock.advance(5000);
    s.notices.say(end(8, 'card', 'ready', 'Dark'));
    await s.clock.advance(5000);
    expect(s.notices.current.value?.text).toBe('written Dark');
    await s.clock.advance(3000);
    expect(s.notices.current.value).toBeNull();
    expect(s.lines()).toBe(2);
  });

  it('a name with «$&» is put in as written', () => {
    const s = setup();
    s.notices.say(end(7, 'card', 'ready', '$& cost'));
    expect(s.notices.current.value?.text).toBe('written $& cost');
  });

  it('trial links only to new knowledge: its own words, «Открыть»', () => {
    const s = setup();
    s.notices.say({ ...end(7, 'links', 'ready'), onlyNew: true });
    expect(s.notices.current.value).toEqual({
      id: 7,
      text: 'trial: links only to new knowledge',
      action: 'open',
    });
  });

  it('nothing to act on does nothing', () => {
    const s = setup();
    s.notices.act();
    s.notices.dismiss();
    expect(s.opens).toEqual([]);
    expect(s.notices.current.value).toBeNull();
  });
});
