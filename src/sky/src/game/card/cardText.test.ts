import { describe, expect, it } from 'vitest';
import {
  cardMarks,
  cardOffer,
  checkMark,
  markOf,
  mentionStar,
  paragraphs,
  type SavedBase,
  type WritingInput,
} from './cardText';
import type { Mention } from '../core/model';
import { pageView } from '../journey/pageStars';
import { cardOf, knowledgeView } from '../core/testing';

const mention = (start: number, length: number, to: number | null = 7): Mention => ({ start, length, to });
const idle: WritingInput = { phase: 'none', kind: 'card', error: null };

describe('paragraphs', () => {
  it('splits by a blank line and keeps plain text whole', () => {
    expect(paragraphs('one\n\ntwo\n\n\nthree', [])).toEqual([
      [{ kind: 'text', text: 'one' }],
      [{ kind: 'text', text: 'two' }],
      [{ kind: 'text', text: 'three' }],
    ]);
  });

  it('cuts a star word out of the text', () => {
    const m = mention(4, 5);
    expect(paragraphs('see light now', [m])).toEqual([
      [
        { kind: 'text', text: 'see ' },
        { kind: 'star', text: 'light', to: 7, mention: m },
        { kind: 'text', text: ' now' },
      ],
    ]);
  });

  it('puts a star word of the second paragraph at its own offset', () => {
    const text = 'ab\n\ncd star';
    const m = mention(7, 4);
    expect(paragraphs(text, [m])[1]).toEqual([
      { kind: 'text', text: 'cd ' },
      { kind: 'star', text: 'star', to: 7, mention: m },
    ]);
  });

  it('skips a mention outside the text', () => {
    expect(paragraphs('short', [mention(3, 10), mention(-1, 2), mention(9, 1)])).toEqual([
      [{ kind: 'text', text: 'short' }],
    ]);
  });

  it('skips a mention that overlaps an earlier one', () => {
    const first = mention(0, 5, 1);
    const result = paragraphs('abcdefghij', [mention(3, 4, 2), first]);
    expect(result).toEqual([
      [
        { kind: 'star', text: 'abcde', to: 1, mention: first },
        { kind: 'text', text: 'fghij' },
      ],
    ]);
  });

  it('skips a mention that crosses a paragraph boundary', () => {
    expect(paragraphs('abc\n\ndef', [mention(1, 6)])).toEqual([
      [{ kind: 'text', text: 'abc' }],
      [{ kind: 'text', text: 'def' }],
    ]);
  });

  it('keeps offsets right after a surrogate pair', () => {
    const text = 'a😀 star';
    const m = mention(4, 4);
    expect(text.slice(4, 8)).toBe('star');
    expect(paragraphs(text, [m])[0]).toEqual([
      { kind: 'text', text: 'a😀 ' },
      { kind: 'star', text: 'star', to: 7, mention: m },
    ]);
  });

  it('keeps a mention with no target as a dim word of its own, with nowhere to fly', () => {
    const dead = mention(5, 4, null);
    expect(paragraphs('some word here', [dead])).toEqual([
      [
        { kind: 'text', text: 'some ' },
        { kind: 'dim', text: 'word', mention: dead },
        { kind: 'text', text: ' here' },
      ],
    ]);
  });
});

describe('checkMark', () => {
  it('names the four marks', () => {
    expect(checkMark(cardOf([], { verification: 'ai_created', check: 'pending' }))).toBe('checking');
    expect(checkMark(cardOf([], { verification: 'ai_created', check: 'deferred' }))).toBe('queued');
    expect(checkMark(cardOf([], { verification: 'ai_verified', check: 'done' }))).toBe('ai_verified');
    expect(checkMark(cardOf([], { verification: 'ai_created', check: 'failed' }))).toBe('ai_created');
  });

  it('adds nothing for none and keeps the marks of a source and of a person', () => {
    expect(markOf('ai_created', 'none')).toBe('ai_created');
    expect(markOf('has_source', 'pending')).toBe('has_source');
    expect(markOf('human_verified', 'none')).toBe('human_verified');
  });
});

describe('cardMarks', () => {
  const base: SavedBase = {
    verification: 'ai_created',
    check: 'pending',
    corrections: ['fixed'],
    savedLength: 10,
  };

  it('has no marks without a card', () => {
    expect(cardMarks(knowledgeView(1))).toBeNull();
  });

  it('gives a saved card its own mark and corrections', () => {
    const card = cardOf([], { verification: 'ai_verified', check: 'done', corrections: ['fixed'] });
    expect(cardMarks(knowledgeView(1, [], card))).toEqual({
      first: 'ai_verified',
      corrections: ['fixed'],
      trial: null,
    });
  });

  it('marks a trial card with the trial line above its plain mark', () => {
    const view = { ...knowledgeView(1, [], cardOf()), trial: 'card' as const };
    expect(cardMarks(view)).toEqual({ first: 'ai_created', corrections: [], trial: 'card' });
  });

  it('gives a trial «more» two marks: the saved paragraph own one and the trial one', () => {
    const card = cardOf([], { verification: 'ai_created', check: 'none', extended: true });
    const view = { ...knowledgeView(1, [], card), trial: 'more' as const };
    expect(cardMarks(view, base)).toEqual({ first: 'checking', corrections: ['fixed'], trial: 'more' });
  });

  it('falls back to the card marks when the saved base is not known', () => {
    const view = { ...knowledgeView(1, [], cardOf()), trial: 'more' as const };
    expect(cardMarks(view)).toEqual({ first: 'ai_created', corrections: [], trial: 'more' });
  });
});

describe('mentionStar', () => {
  const link = {
    to: 7,
    name: 'Light',
    kind: 'concept',
    family: null,
    label: null,
    claim: null,
    status: null,
    confirmed: true,
  } as const;

  it('takes the name from the text and the kind from the link with the same target', () => {
    const card = cardOf([link], { description: 'see light now' });
    expect(mentionStar(card, mention(4, 5))).toEqual({ id: 7, name: 'light', kind: 'concept' });
  });

  it('has no kind when no link leads there', () => {
    const card = cardOf([], { description: 'see light now' });
    expect(mentionStar(card, mention(4, 5, 9))).toEqual({ id: 9, name: 'light', kind: null });
  });

  it('has no star for a mention with no target', () => {
    expect(mentionStar(cardOf(), mention(0, 2, null))).toBeNull();
  });
});

describe('cardOffer', () => {
  const saved = cardOf();

  it('offers to write when there is no card: with an article, without one, a foreign star', () => {
    const withArticle = { ...knowledgeView(1), articleStart: 'An article.' };
    const noArticle = { ...knowledgeView(2), origin: 'ai' as const };
    const foreign = { ...knowledgeView(3), origin: 'wikipedia' as const, articleStart: null };
    for (const view of [withArticle, noArticle, foreign])
      expect(cardOffer(view, idle)).toEqual({ offer: 'write' });
  });

  it('offers nothing to write at a star only the page knows: the line says why (F002 1.1, §161)', () => {
    expect(cardOffer(pageView(9, 'Page star'), idle)).toEqual({ offer: 'unsaved' });
  });

  it('waits while a writing of this knowledge goes on', () => {
    expect(cardOffer(knowledgeView(1), { phase: 'writing', kind: 'card', error: null })).toEqual({
      offer: 'waiting',
      kind: 'card',
    });
    expect(cardOffer(knowledgeView(1, [], saved), { phase: 'writing', kind: 'more', error: null })).toEqual({
      offer: 'waiting',
      kind: 'more',
    });
  });

  it('waits when another device is writing', () => {
    expect(cardOffer({ ...knowledgeView(1), cardWriting: true }, idle)).toEqual({
      offer: 'waiting',
      kind: 'card',
    });
    expect(cardOffer({ ...knowledgeView(1, [], saved), cardWriting: true }, idle)).toEqual({
      offer: 'waiting',
      kind: 'more',
    });
  });

  it('offers a retry of what failed, for a card and for «more»', () => {
    expect(cardOffer(knowledgeView(1), { phase: 'failed', kind: 'card', error: 'timeout' })).toEqual({
      offer: 'failed',
      kind: 'card',
      error: 'timeout',
    });
    expect(cardOffer(knowledgeView(1, [], saved), { phase: 'failed', kind: 'more', error: null })).toEqual({
      offer: 'failed',
      kind: 'more',
      error: null,
    });
  });

  it('keeps «Повторить» away when the same refusal would come again (403, 404)', () => {
    const refused = { phase: 'failed', kind: 'card', error: 'нельзя', retry: false } as const;
    expect(cardOffer(knowledgeView(1), refused)).toEqual({
      offer: 'failed',
      kind: 'card',
      error: 'нельзя',
      retry: false,
    });
  });

  it('waits, without «Повторить», when another tab began writing after a local failure', () => {
    const writing = { ...knowledgeView(1), cardWriting: true };
    expect(cardOffer(writing, { phase: 'failed', kind: 'card', error: 'timeout' })).toEqual({
      offer: 'waiting',
      kind: 'card',
    });
  });

  it('offers «more» on a saved card that is not extended', () => {
    expect(cardOffer(knowledgeView(1, [], saved), idle)).toEqual({ offer: 'more' });
  });

  it('offers nothing on an extended card', () => {
    expect(cardOffer(knowledgeView(1, [], cardOf([], { extended: true })), idle)).toEqual({
      offer: 'nothing',
    });
  });

  it('offers nothing on a trial card or a trial «more»', () => {
    expect(cardOffer({ ...knowledgeView(1, [], saved), trial: 'card' }, idle)).toEqual({ offer: 'nothing' });
    expect(
      cardOffer({ ...knowledgeView(1, [], cardOf([], { extended: true })), trial: 'more' }, idle),
    ).toEqual({
      offer: 'nothing',
    });
  });
});
