// What the window offers about the links of a star (F002 1.2, clarifications 23 and 24), state by state, and
// how the writing slot behaves while a links search goes on.

import { describe, expect, it } from 'vitest';
import { cardOffer, linksOffer, listedLinks, type WritingInput } from './cardText';
import { pageView } from '../journey/pageStars';
import { cardOf, knowledgeView, way } from '../core/testing';

const idle: WritingInput = { phase: 'none', kind: 'card', error: null };
const searching: WritingInput = { phase: 'writing', kind: 'links', error: null };
const failed = (error: string | null, retry?: boolean): WritingInput => ({
  phase: 'failed',
  kind: 'links',
  error,
  ...(retry === undefined ? {} : { retry }),
});
const withWays = knowledgeView(1, [way(2)]);
const bare = knowledgeView(1);

describe('linksOffer', () => {
  it('shows the ways a star has, with a card or without one', () => {
    expect(linksOffer(withWays, idle, false)).toEqual({ offer: 'show' });
    expect(linksOffer(knowledgeView(1, [way(2)], cardOf()), idle, false)).toEqual({ offer: 'show' });
  });

  it('asks the AI for a star with no card and no ways', () => {
    expect(linksOffer(bare, idle, false)).toEqual({ offer: 'ask' });
  });

  it('has nothing for a card with no ways left, and nothing for a service without the address', () => {
    expect(linksOffer(knowledgeView(1, [], cardOf()), idle, false)).toEqual({ offer: 'none' });
    expect(linksOffer({ ...bare, linksAsk: false }, idle, false)).toEqual({ offer: 'none' });
  });

  it('has nothing for a star only the page knows', () => {
    expect(linksOffer(pageView(9, 'Page star'), idle, false)).toEqual({ offer: 'none' });
  });

  it('has no button during a flight', () => {
    expect(linksOffer(withWays, idle, true)).toEqual({ offer: 'none' });
    expect(linksOffer(bare, idle, true)).toEqual({ offer: 'none' });
  });

  it('does not ask while a card is written here or elsewhere, but still shows ways', () => {
    for (const writing of [
      { ...idle, phase: 'writing' as const },
      { ...idle, phase: 'writing' as const, kind: 'more' as const },
    ])
      expect(linksOffer(bare, writing, false)).toEqual({ offer: 'none' });
    expect(linksOffer({ ...bare, cardWriting: true }, idle, false)).toEqual({ offer: 'none' });
    expect(linksOffer({ ...withWays, cardWriting: true }, idle, false)).toEqual({ offer: 'show' });
  });

  it('is the line without a button while the links are searched here or by another device', () => {
    expect(linksOffer(bare, searching, false)).toEqual({ offer: 'waiting' });
    expect(linksOffer({ ...bare, linksWriting: true }, idle, false)).toEqual({ offer: 'waiting' });
    // the line shows in a flight too: it is the state, not a button
    expect(linksOffer(bare, searching, true)).toEqual({ offer: 'waiting' });
  });

  it('is the error of a failed search with a retry, unless the service forbade it', () => {
    expect(linksOffer(bare, failed('AI is down'), false)).toEqual({
      offer: 'failed',
      error: 'AI is down',
      retry: true,
    });
    expect(linksOffer(bare, failed('dry', false), false)).toEqual({
      offer: 'failed',
      error: 'dry',
      retry: false,
    });
  });

  it('offers nothing for a local failure once another device begins a card (clarification 7)', () => {
    const another = { ...bare, cardWriting: true };
    expect(linksOffer(another, failed('AI is down'), false)).toEqual({ offer: 'none' });
  });

  it('keeps showing ways of a star whose failed writing was a card', () => {
    expect(linksOffer(withWays, { phase: 'failed', kind: 'card', error: 'x' }, false)).toEqual({
      offer: 'show',
    });
  });
});

describe('a star the sky no longer shows', () => {
  it('offers no «Связи» for its ways: the card lists them, the sky has nowhere to show them', () => {
    expect(linksOffer(withWays, idle, false, false)).toEqual({ offer: 'none' });
    expect(linksOffer(bare, idle, false, false)).toEqual({ offer: 'ask' });
  });

  it('the window lists the ways of a star without a card when the sky does not show it', () => {
    expect(listedLinks(withWays, false).map(({ link }) => link)).toEqual(withWays.ways);
    expect(listedLinks(withWays, true)).toEqual([]);
    const carded = knowledgeView(1, [way(2)], cardOf());
    expect(listedLinks(carded, false).map(({ mark }) => mark)).toEqual(carded.card?.links.map(() => null));
  });

  it('keeps the marks of the AI on the ways it lists (article 10): «создано ИИ», «✓» for a confirmed target', () => {
    const proposed = knowledgeView(1, [
      { ...way(2), claim: 'связь', confirmed: true },
      { ...way(3), claim: 'связь', confirmed: false },
      way(4),
    ]);
    expect(listedLinks(proposed, false).map(({ mark }) => mark)).toEqual([
      { aiMade: true, confirmed: true },
      { aiMade: true, confirmed: false },
      // A way of the rule carries no claim: no mark.
      { aiMade: false, confirmed: false },
    ]);
  });
});

describe('a failed links search overtaken (review of T21)', () => {
  it('gives way to ways or a card that came since', () => {
    expect(linksOffer(withWays, failed('AI is down'), false)).toEqual({ offer: 'show' });
    const carded = knowledgeView(1, [], cardOf());
    expect(linksOffer(carded, failed('AI is down'), false)).toEqual({ offer: 'none' });
  });

  it('keeps its text during a flight, without «Повторить»', () => {
    expect(linksOffer(bare, failed('AI is down'), true)).toEqual({
      offer: 'failed',
      error: 'AI is down',
      retry: false,
    });
  });
});

describe('cardOffer beside a links search', () => {
  it('offers nothing in the writing slot while the links are searched, here or elsewhere', () => {
    expect(cardOffer(bare, searching)).toEqual({ offer: 'nothing' });
    expect(cardOffer({ ...bare, linksWriting: true }, idle)).toEqual({ offer: 'nothing' });
  });

  it('offers to write the card again after a failed links search', () => {
    expect(cardOffer(bare, failed('AI is down'))).toEqual({ offer: 'write' });
  });

  it('still waits for a card when another device writes it', () => {
    expect(cardOffer({ ...bare, cardWriting: true }, idle)).toEqual({ offer: 'waiting', kind: 'card' });
  });
});
