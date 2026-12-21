import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { AuthorState } from './authorState';
import { Outcomes } from './outcomes';
import type { KnowledgeId } from '../core/model';
import type { WritingEnd } from '../core/ports';
import { FakeSight, flush } from '../core/testing';

const end = (
  id: number,
  kind: WritingEnd['kind'] = 'card',
  result: WritingEnd['result'] = 'ready',
  own = true,
): WritingEnd => ({ id, kind, result, own, name: `n${String(id)}`, reason: '' });

function setup(merged: Record<number, number> = {}) {
  const sight = new FakeSight();
  const opened = signal<KnowledgeId | null>(null);
  const other = { window: false, field: false, revealing: false, refused: false };
  const author = new AuthorState({
    revealing: () => other.revealing,
    windowOpen: () => opened.peek() !== null || other.window,
    field: { inField: () => other.field },
    sight,
  });
  const events: string[] = [];
  const outcomes = new Outcomes({
    author,
    opened,
    same: (a, b) => (merged[a] ?? a) === (merged[b] ?? b),
    sight,
    buzz: { buzz: () => events.push('buzz') },
    notices: {
      say: (e) => events.push(`say ${String(e.id)} ${e.kind} ${e.result}`),
      retried: (id) => events.push(`retried ${String(id)}`),
    },
    open: (id) => {
      events.push(`open ${String(id)}`);
      opened.value = id;
    },
    show: (id) => {
      events.push(`show ${String(id)}`);
      return !other.refused;
    },
  });
  return { sight, opened, other, author, events, outcomes };
}

describe('Outcomes (clarification 22)', () => {
  it('a free author who pressed here gets the window at once, with the buzz', async () => {
    const s = setup();
    s.outcomes.settled(end(7));
    await flush();
    expect(s.events).toEqual(['buzz', 'open 7']);
  });

  it('12a: during a flight the window stays shut and the line says «Читать»', async () => {
    const s = setup();
    s.author.feed(true, false);
    s.outcomes.settled(end(7));
    await flush();
    expect(s.events).toEqual(['buzz', 'say 7 card ready']);
  });

  it('12b: with the window of another star or the question open, that window stays', async () => {
    const s = setup();
    s.opened.value = 8;
    s.outcomes.settled(end(7, 'more'));
    s.opened.value = null;
    s.other.window = true;
    s.outcomes.settled(end(9));
    await flush();
    expect(s.events).toEqual(['buzz', 'say 7 more ready', 'buzz', 'say 9 card ready']);
  });

  it('does not open under the hands of an author typing in a field, nor during a reveal', async () => {
    const s = setup();
    s.other.field = true;
    s.outcomes.settled(end(7));
    s.other.field = false;
    s.author.feed(false, true);
    s.outcomes.settled(end(8));
    await flush();
    expect(s.events).toEqual(['buzz', 'say 7 card ready', 'buzz', 'say 8 card ready']);
  });

  it('12c: two ends almost at once — the first opens its window, the second goes to the line', async () => {
    const s = setup();
    s.outcomes.settled(end(7));
    s.outcomes.settled(end(8));
    await flush();
    expect(s.events).toEqual(['buzz', 'open 7', 'buzz', 'say 8 card ready']);
  });

  it('12d: a failure of a free author opens the window with the text and «Повторить»; no buzz', async () => {
    const s = setup();
    s.outcomes.settled(end(7, 'card', 'failed'));
    await flush();
    expect(s.events).toEqual(['open 7']);
  });

  it('says nothing when the window of that star is open, even a failure, by the merged number too', async () => {
    const s = setup({ 70: 7 });
    s.opened.value = 70;
    s.outcomes.settled(end(7, 'card', 'failed'));
    s.outcomes.settled(end(7, 'more'));
    await flush();
    expect(s.events).toEqual(['buzz']);
  });

  it('an end this tab did not press never opens a window: the line only', async () => {
    const s = setup();
    s.outcomes.settled(end(7, 'card', 'ready', false));
    s.outcomes.settled(end(8, 'links', 'ready', false));
    await flush();
    expect(s.events).toEqual(['buzz', 'say 7 card ready', 'buzz', 'say 8 links ready']);
  });

  it('a hidden tab decides at the moment it is shown again', async () => {
    const s = setup();
    s.sight.set(false);
    s.outcomes.settled(end(7));
    await flush();
    expect(s.events).toEqual([]);
    s.author.feed(true, false);
    s.sight.set(true);
    await flush();
    expect(s.events).toEqual(['buzz', 'say 7 card ready']);
  });

  it('links found: a free author who pressed sees the show, one who is not gets «Показать»', async () => {
    const s = setup();
    s.outcomes.settled(end(7, 'links'));
    s.author.feed(true, false);
    s.outcomes.settled(end(8, 'links'));
    await flush();
    expect(s.events).toEqual(['buzz', 'show 7', 'buzz', 'say 8 links ready']);
  });

  it('links found for a star the sky no longer shows: the show refuses, the line says «Показать»', async () => {
    const s = setup();
    s.other.refused = true;
    s.outcomes.settled(end(7, 'links'));
    await flush();
    expect(s.events).toEqual(['buzz', 'show 7', 'say 7 links ready']);
  });

  it('an end settled right after a held answer began to gather: a message, never the window or the show', async () => {
    const s = setup();
    // The frame fed the author before the director moved; the held answer gathers in the same frame.
    s.author.feed(false, false);
    s.other.revealing = true;
    s.outcomes.settled(end(7, 'links'));
    s.outcomes.settled(end(8));
    await flush();
    expect(s.events).toEqual(['buzz', 'say 7 links ready', 'buzz', 'say 8 card ready']);
  });

  it('links not found: the window with the text, like a card', async () => {
    const s = setup();
    s.outcomes.settled(end(7, 'links', 'failed'));
    await flush();
    expect(s.events).toEqual(['open 7']);
  });

  it('trial links that lead only to new knowledge: the message, never the show or the window', async () => {
    const s = setup();
    s.outcomes.settled({ ...end(7, 'links', 'ready'), onlyNew: true });
    await flush();
    expect(s.events).toEqual(['buzz', 'say 7 links ready']);
  });

  it('the only-new message is said with the window of that star open too: the window shows no change', async () => {
    const s = setup();
    s.opened.value = 7;
    s.outcomes.settled({ ...end(7, 'links', 'ready'), onlyNew: true });
    await flush();
    expect(s.events).toEqual(['buzz', 'say 7 links ready']);
  });

  it('passes «Повторить» to the line', () => {
    const s = setup();
    s.outcomes.retried(7);
    expect(s.events).toEqual(['retried 7']);
  });
});
