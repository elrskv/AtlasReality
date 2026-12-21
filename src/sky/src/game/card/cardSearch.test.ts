import { describe, expect, it } from 'vitest';
import { postOutcome, searchOutcome, searchPause, type WritingKind } from './cardSearch';
import type { KnowledgeView } from '../core/model';
import { fail, ok } from '../core/result';
import { cardOf, knowledgeView } from '../core/testing';

const view = (card: 'none' | 'plain' | 'extended', writing: boolean): KnowledgeView => ({
  ...knowledgeView(1, [], card === 'none' ? null : cardOf([], { extended: card === 'extended' })),
  cardWriting: writing,
});

const seen = { pressedAt: 0, seenWriting: true };
const unseen = { pressedAt: 0, seenWriting: false };

describe('searchOutcome: the table of clarification 5', () => {
  describe.each<[WritingKind, 'plain' | 'extended']>([
    ['card', 'plain'],
    ['more', 'extended'],
  ])('for %s', (kind, done) => {
    const none = kind === 'card' ? 'none' : 'plain';

    it('row 1: the card is there (extended, for more) -> ready', () => {
      expect(searchOutcome(kind, ok(view(done, false)), unseen, 0)).toBe('ready');
      expect(searchOutcome(kind, ok(view(done, true)), seen, 99_000)).toBe('ready');
    });

    it('row 2: being written -> wait', () => {
      expect(searchOutcome(kind, ok(view(none, true)), unseen, 50_000)).toBe('wait');
    });

    it('row 3: not there, not writing, seen writing -> not-written', () => {
      expect(searchOutcome(kind, ok(view(none, false)), seen, 1_000)).toBe('not-written');
    });

    it('row 4: not there, never seen writing, under 10 s -> wait', () => {
      expect(searchOutcome(kind, ok(view(none, false)), unseen, 9_999)).toBe('wait');
    });

    it('row 5: not there, never seen writing, 10 s and more -> forget', () => {
      expect(searchOutcome(kind, ok(view(none, false)), unseen, 10_000)).toBe('forget');
    });

    it('row 6: 404 with the body of the service -> gone', () => {
      expect(searchOutcome(kind, fail('service', 'нет', 'not-found', 404), unseen, 0)).toBe('gone');
    });

    it('row 7: no link, 5xx, a 404 with no service body -> again', () => {
      expect(searchOutcome(kind, fail('offline', 'нет связи'), seen, 0)).toBe('again');
      expect(searchOutcome(kind, fail('service', 'ошибка', null, 500), seen, 0)).toBe('again');
      expect(searchOutcome(kind, fail('service', 'ошибка', null, 404), seen, 0)).toBe('again');
    });
  });

  it('a card not extended is not the end of «more»', () => {
    expect(searchOutcome('more', ok(view('plain', false)), seen, 0)).toBe('not-written');
  });
});

describe('searchPause', () => {
  it('is 2 s for the first 200 s and 5 s after', () => {
    expect(searchPause(0)).toBe(2_000);
    expect(searchPause(199_999)).toBe(2_000);
    expect(searchPause(200_000)).toBe(5_000);
  });
});

describe('postOutcome', () => {
  it('ready on an answer', () => {
    expect(postOutcome(ok(1), false, false)).toBe('ready');
  });

  it('409 is a search, not an error', () => {
    expect(postOutcome(fail('service', 'пишется', 'card-in-progress', 409), false, false)).toBe('search');
  });

  it('no link on an ordinary page is a search; on a trial page and for a retry it is no link', () => {
    expect(postOutcome(fail('offline', 'x'), false, false)).toBe('search');
    expect(postOutcome(fail('offline', 'x'), true, false)).toBe('no-link');
    expect(postOutcome(fail('offline', 'x'), false, true)).toBe('no-link');
  });

  it('any other answer of the service fails with its text', () => {
    expect(postOutcome(fail('service', 'ИИ не ответил', 'ai-timeout', 504), false, false)).toEqual({
      failed: 'ИИ не ответил',
      retry: true,
    });
    expect(postOutcome(fail('service', 'boom', 'internal', 500), true, true)).toEqual({
      failed: 'boom',
      retry: true,
    });
  });

  it('an error with no code of the service (a proxy 500) proves nothing: a search, or no link', () => {
    expect(postOutcome(fail('service', 'boom', null, 500), false, false)).toBe('search');
    expect(postOutcome(fail('service', 'boom', null, 500), true, false)).toBe('no-link');
    expect(postOutcome(fail('service', 'boom', null, 500), false, true)).toBe('no-link');
  });
});
