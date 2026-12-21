// The window's view-model on every state of the card window (spec F002, T10). The repository has no DOM
// test environment, so what to draw is tested here as pure functions; the drawing is checked in the browser (T11).

import { describe, expect, it } from 'vitest';
import { cardOffer, linksOffer, type SavedBase, type WritingInput } from '../../game/card/cardText';
import type { Writing } from '../../game/card/cardWriting';
import type { CardLink } from '../../game/core/model';
import { cardOf, knowledgeView, way } from '../../game/core/testing';
import { linkParts, textLayout, waitOf } from './cardView';
import { locale } from '../locales/locale';

const link = (overrides: Partial<CardLink> = {}): CardLink => ({
  to: 2,
  name: 'two',
  kind: null,
  family: null,
  label: null,
  claim: null,
  status: null,
  confirmed: true,
  ...overrides,
});

const writing = (overrides: Partial<Writing> = {}): Writing => ({
  kind: 'card',
  phase: 'writing',
  pressedAt: 10_000,
  p50: 8,
  seenWriting: false,
  op: 'op',
  error: null,
  ...overrides,
});

describe('waitOf', () => {
  it('counts whole seconds from the press and carries the median', () => {
    expect(waitOf('card', writing(), 22_900, 5)).toEqual({ kind: 'card', elapsed: 12, typical: 8 });
  });

  it('takes the median of the view when the sky holds no writing, and has no counter', () => {
    expect(waitOf('more', undefined, 22_900, 7.4)).toEqual({ kind: 'more', elapsed: null, typical: 7 });
  });

  it('never counts a negative time', () => {
    expect(waitOf('card', writing(), 5_000, 8).elapsed).toBe(0);
  });

  it('says nothing of the usual time when no median is known', () => {
    expect(waitOf('card', writing({ p50: 0 }), 11_000, 0).typical).toBeNull();
  });

  it('counts the search of links with no usual time, whatever median the card has', () => {
    expect(waitOf('links', writing({ kind: 'links', p50: 8 }), 22_900, 5)).toEqual({
      kind: 'links',
      elapsed: 12,
      typical: null,
    });
    expect(waitOf('links', undefined, 22_900, 7)).toEqual({ kind: 'links', elapsed: null, typical: null });
  });
});

describe('the links part with its words', () => {
  const input = (overrides: Partial<WritingInput>): WritingInput => ({
    phase: 'none',
    kind: 'card',
    error: null,
    ...overrides,
  });

  it('draws the states of the links button and the search line side by side with the card offer', () => {
    const bare = knowledgeView(1);
    expect(linksOffer(bare, input({}), false)).toEqual({ offer: 'ask' });
    expect(cardOffer(bare, input({}))).toEqual({ offer: 'write' });
    const searching = input({ phase: 'writing', kind: 'links' });
    expect(linksOffer(bare, searching, false)).toEqual({ offer: 'waiting' });
    expect(cardOffer(bare, searching)).toEqual({ offer: 'nothing' });
    expect(linksOffer(knowledgeView(1, [way(2)]), input({}), false)).toEqual({ offer: 'show' });
  });

  it('has words in the locale for the button, the line and the error of the links', () => {
    const s = locale.strings;
    for (const text of [s.linksButton, s.linksSearching, s.linksFailed]) expect(text).not.toBe('');
    expect(locale.errors['links-in-progress']).not.toBe('');
  });
});

describe('the offer with its wait', () => {
  const view = knowledgeView(1);
  const input = (overrides: Partial<WritingInput>): WritingInput => ({
    phase: 'none',
    kind: 'card',
    error: null,
    ...overrides,
  });

  it('is the button for a knowledge with no card', () => {
    expect(cardOffer(view, input({}))).toEqual({ offer: 'write' });
  });

  it('is «ещё» for a saved card that is not extended', () => {
    expect(cardOffer(knowledgeView(1, [], cardOf()), input({}))).toEqual({ offer: 'more' });
  });

  it('is the wait with its counter while a writing is on', () => {
    const offer = cardOffer(view, input({ phase: 'writing' }));
    expect(offer).toEqual({ offer: 'waiting', kind: 'card' });
    expect(waitOf('card', writing(), 25_000, 8)).toMatchObject({ elapsed: 15, typical: 8 });
  });

  it('is the error with the service text and a retry of what failed', () => {
    expect(cardOffer(view, input({ phase: 'failed', kind: 'more', error: 'AI is down' }))).toEqual({
      offer: 'failed',
      kind: 'more',
      error: 'AI is down',
    });
  });

  it('has words in the locale for every state it draws', () => {
    const s = locale.strings;
    for (const text of [s.cardWrite, s.cardMore, s.cardRetry, s.cardWaitingCard, s.cardWaitingMore])
      expect(text).not.toBe('');
    for (const text of [s.cardWritingFailed, s.cardMoreFailed, s.cardTrialCard, s.cardTrialMore])
      expect(text).not.toBe('');
  });
});

describe('textLayout', () => {
  it('is null for a knowledge with no card', () => {
    expect(textLayout(knowledgeView(1), null)).toBeNull();
  });

  it('puts every paragraph above the mark of a saved card', () => {
    const card = cardOf([], { description: 'one\n\ntwo', check: 'pending' });
    const layout = textLayout(knowledgeView(1, [], card), null);
    expect(layout?.head).toHaveLength(2);
    expect(layout?.tail).toHaveLength(0);
    expect(layout?.marks).toEqual({ first: 'checking', corrections: [], trial: null });
  });

  it('carries the corrections of the check', () => {
    const card = cardOf([], { verification: 'ai_verified', check: 'done', corrections: ['fixed a date'] });
    expect(textLayout(knowledgeView(1, [], card), null)?.marks).toEqual({
      first: 'ai_verified',
      corrections: ['fixed a date'],
      trial: null,
    });
  });

  it('marks a trial card as trial, with its plain mark', () => {
    const view = { ...knowledgeView(1, [], cardOf()), trial: 'card' as const };
    expect(textLayout(view, null)?.marks).toEqual({ first: 'ai_created', corrections: [], trial: 'card' });
  });

  it('splits a trial «more» over a checked card: the saved paragraph with its own mark, then the trial one', () => {
    const saved = 'first';
    const card = cardOf([], { description: `${saved}\n\nsecond`, extended: true });
    const base: SavedBase = {
      verification: 'ai_verified',
      check: 'done',
      corrections: ['fixed'],
      savedLength: saved.length,
    };
    const view = { ...knowledgeView(1, [], card), trial: 'more' as const };
    const layout = textLayout(view, base);
    expect(layout?.head).toEqual([[{ kind: 'text', text: 'first' }]]);
    expect(layout?.tail).toEqual([[{ kind: 'text', text: 'second' }]]);
    expect(layout?.marks).toEqual({ first: 'ai_verified', corrections: ['fixed'], trial: 'more' });
  });

  it('shows a trial «more» without a base as one text with the trial line', () => {
    const view = { ...knowledgeView(1, [], cardOf([], { description: 'a\n\nb' })), trial: 'more' as const };
    const layout = textLayout(view, null);
    expect(layout?.head).toHaveLength(2);
    expect(layout?.tail).toHaveLength(0);
    expect(layout?.marks.trial).toBe('more');
  });

  it('keeps a star word of the second paragraph', () => {
    const card = cardOf([link()], {
      description: 'ab\n\ncd star',
      mentions: [{ start: 7, length: 4, to: 2 }],
    });
    const layout = textLayout(knowledgeView(1, [], card), null);
    expect(layout?.head[1]?.some((segment) => segment.kind === 'star')).toBe(true);
  });

  it('has a locale line for every mark the layout can give', () => {
    for (const mark of ['checking', 'queued'] as const) expect(locale.cardMark[mark]).not.toBe('');
    for (const mark of ['ai_created', 'ai_verified', 'has_source', 'human_verified'] as const)
      expect(locale.verification[mark]).not.toBe('');
  });
});

describe('linkParts', () => {
  it('is dim and not a button for a link with no target', () => {
    expect(linkParts(link({ to: null })).dim).toBe(true);
    expect(linkParts(link()).dim).toBe(false);
  });

  it('keeps the claim line, and drops an empty one', () => {
    expect(linkParts(link({ claim: ' it binds ' })).claim).toBe('it binds');
    expect(linkParts(link({ claim: '  ' })).claim).toBeNull();
    expect(linkParts(link({ claim: null })).claim).toBeNull();
  });

  it('gives a word only to theory, hypothesis and interpretation', () => {
    expect(linkParts(link({ status: 'theory' })).word).toBe('theory');
    expect(linkParts(link({ status: 'hypothesis' })).word).toBe('hypothesis');
    expect(linkParts(link({ status: 'interpretation' })).word).toBe('interpretation');
    expect(linkParts(link({ status: 'established' })).word).toBeNull();
    expect(linkParts(link({ status: null })).word).toBeNull();
  });

  it('has a locale word for each', () => {
    for (const word of ['theory', 'hypothesis', 'interpretation'] as const)
      expect(locale.linkWord[word]).not.toBe('');
  });
});
