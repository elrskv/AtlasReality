import { describe, expect, it } from 'vitest';
import {
  busyVerdict,
  postOutcome,
  searchOutcome,
  signOf,
  writtenOutcome,
  type WritingKind,
} from './cardSearch';
import type { KnowledgeView } from '../core/model';
import { fail, ok } from '../core/result';
import { cardOf, knowledgeView, way } from '../core/testing';

interface Shape {
  readonly card?: 'plain' | 'extended';
  readonly cardWriting?: boolean;
  readonly linksWriting?: boolean;
  readonly ways?: boolean;
}

const view = ({ card, cardWriting = false, linksWriting = false, ways = false }: Shape): KnowledgeView => ({
  ...knowledgeView(
    1,
    ways ? [way(2)] : [],
    card === undefined ? null : cardOf([], { extended: card === 'extended' }),
  ),
  cardWriting,
  linksWriting,
});

const seen = { pressedAt: 0, seenWriting: true };
const unseen = { pressedAt: 0, seenWriting: false };

describe('searchOutcome for links (clarification 24, «Занято»)', () => {
  it('a card is there -> ready, whatever the sign says', () => {
    expect(searchOutcome('links', ok(view({ card: 'plain' })), unseen, 0)).toBe('ready');
    expect(searchOutcome('links', ok(view({ card: 'plain', linksWriting: true })), seen, 0)).toBe('ready');
  });

  it('the sign is true -> wait', () => {
    expect(searchOutcome('links', ok(view({ linksWriting: true })), unseen, 99_000)).toBe('wait');
  });

  it('ways seen while the sign is still true are not the end yet -> wait', () => {
    expect(searchOutcome('links', ok(view({ linksWriting: true, ways: true })), seen, 0)).toBe('wait');
  });

  it('the sign is false and there are ways -> ready', () => {
    expect(searchOutcome('links', ok(view({ ways: true })), unseen, 0)).toBe('ready');
  });

  it('the sign is false, no ways, the sign was seen -> forget (silent), never not-written', () => {
    expect(searchOutcome('links', ok(view({})), seen, 1_000)).toBe('forget');
  });

  it('the sign is false, no ways, never seen: wait under 10 s, forget after', () => {
    expect(searchOutcome('links', ok(view({})), unseen, 9_999)).toBe('wait');
    expect(searchOutcome('links', ok(view({})), unseen, 10_000)).toBe('forget');
  });

  it('a card writing of someone else does not stand for the links sign', () => {
    expect(searchOutcome('links', ok(view({ cardWriting: true })), unseen, 0)).toBe('wait');
    expect(searchOutcome('links', ok(view({ cardWriting: true })), seen, 0)).toBe('forget');
  });

  it('404 with the body of the service -> gone; no link -> again', () => {
    expect(searchOutcome('links', fail('service', 'нет', 'not-found', 404), unseen, 0)).toBe('gone');
    expect(searchOutcome('links', fail('offline', 'x'), seen, 0)).toBe('again');
  });
});

describe('the table of clarification 5 for all three kinds', () => {
  const none = (kind: WritingKind): Shape => (kind === 'more' ? { card: 'plain' } : {});
  const writing = (kind: WritingKind): Shape =>
    kind === 'links' ? { linksWriting: true } : { ...none(kind), cardWriting: true };
  const done = (kind: WritingKind): Shape =>
    kind === 'card' ? { card: 'plain' } : kind === 'more' ? { card: 'extended' } : { ways: true };

  it.each<[WritingKind, string]>([
    ['card', 'not-written'],
    ['more', 'not-written'],
    ['links', 'forget'],
  ])('%s: done / writing / nothing after the sign was seen', (kind, ended) => {
    expect(searchOutcome(kind, ok(view(done(kind))), unseen, 0)).toBe('ready');
    expect(searchOutcome(kind, ok(view(writing(kind))), seen, 0)).toBe('wait');
    expect(searchOutcome(kind, ok(view(none(kind))), seen, 0)).toBe(ended);
  });

  it.each<WritingKind>(['card', 'more', 'links'])('%s: never seen: wait under 10 s, then forget', (kind) => {
    expect(searchOutcome(kind, ok(view(none(kind))), unseen, 9_999)).toBe('wait');
    expect(searchOutcome(kind, ok(view(none(kind))), unseen, 10_000)).toBe('forget');
  });
});

describe('writtenOutcome', () => {
  const answer = (v: KnowledgeView, dry = false, untargeted = 0) => ({ view: v, dry, untargeted });

  it('a card, or ways, is ready; a card or «more» is always ready', () => {
    expect(writtenOutcome('links', answer(view({ card: 'plain' })))).toBe('ready');
    expect(writtenOutcome('links', answer(view({ ways: true })))).toBe('ready');
    expect(writtenOutcome('card', answer(view({})))).toBe('ready');
  });

  it('links with nothing: only-new in a trial with untargeted ways, else silent', () => {
    expect(writtenOutcome('links', answer(view({}), true, 2))).toBe('only-new');
    expect(writtenOutcome('links', answer(view({}), true, 0))).toBe('silent');
    expect(writtenOutcome('links', answer(view({}), false, 0))).toBe('silent');
  });
});

describe('signOf', () => {
  it('is the links sign for links, the card sign for the others', () => {
    const v = view({ cardWriting: true });
    expect(signOf('links', v)).toBe(false);
    expect(signOf('card', v)).toBe(true);
    expect(signOf('more', v)).toBe(true);
    expect(signOf('links', view({ linksWriting: true }))).toBe(true);
  });
});

describe('busyVerdict (plan decision 6)', () => {
  it('a links press waits while the card is written, and a seen sign is not needed for that', () => {
    expect(busyVerdict('links', view({ cardWriting: true }), false, 99_000)).toBe('wait');
    expect(busyVerdict('links', view({ cardWriting: true }), true, 0)).toBe('wait');
  });

  it('a links press: the card sign went false after it was seen -> resend', () => {
    expect(busyVerdict('links', view({}), true, 500)).toBe('resend');
  });

  it('a links press: the sign never seen: wait 10 s, then resend', () => {
    expect(busyVerdict('links', view({}), false, 9_999)).toBe('wait');
    expect(busyVerdict('links', view({}), false, 10_000)).toBe('resend');
  });

  it('a card came while waiting for the links press -> card-came, no resend', () => {
    expect(busyVerdict('links', view({ card: 'plain' }), true, 0)).toBe('card-came');
    expect(busyVerdict('links', view({ card: 'plain', cardWriting: true }), false, 0)).toBe('card-came');
  });

  it('a card press waits while the links are proposed, then resends', () => {
    expect(busyVerdict('card', view({ linksWriting: true }), false, 99_000)).toBe('wait');
    expect(busyVerdict('card', view({}), true, 0)).toBe('resend');
    expect(busyVerdict('card', view({}), false, 9_999)).toBe('wait');
    expect(busyVerdict('card', view({}), false, 10_000)).toBe('resend');
  });

  it('a card press: a card already there ends the wait', () => {
    expect(busyVerdict('card', view({ card: 'plain' }), true, 0)).toBe('card-came');
  });

  it('a more press: the extended card ends the wait, a plain one does not', () => {
    expect(busyVerdict('more', view({ card: 'extended' }), true, 0)).toBe('card-came');
    expect(busyVerdict('more', view({ card: 'plain', linksWriting: true }), true, 0)).toBe('wait');
  });
});

describe('postOutcome by the code of a 409', () => {
  const busy = (code: string | null) => fail('service', 'занято', code, 409);

  it('the own code is a search; the other operation is busy', () => {
    expect(postOutcome(busy('card-in-progress'), false, 'card')).toBe('search');
    expect(postOutcome(busy('card-in-progress'), false, 'more')).toBe('search');
    expect(postOutcome(busy('links-in-progress'), false, 'links')).toBe('search');
    expect(postOutcome(busy('links-in-progress'), false, 'card')).toBe('busy');
    expect(postOutcome(busy('links-in-progress'), false, 'more')).toBe('busy');
    expect(postOutcome(busy('card-in-progress'), false, 'links')).toBe('busy');
  });

  it('a 409 without a service code is a search, as before', () => {
    expect(postOutcome(busy(null), false, 'links')).toBe('search');
    expect(postOutcome(busy(null), false, 'card')).toBe('search');
  });

  it('on a trial page any 409 is the service text and «Повторить» (clarification 6)', () => {
    for (const kind of ['card', 'more', 'links'] as const) {
      for (const code of ['card-in-progress', 'links-in-progress', null]) {
        expect(postOutcome(busy(code), true, kind)).toEqual({ failed: 'занято', retry: true });
      }
    }
  });

  it('403 dry-run-forbidden and 404 give the text without «Повторить»', () => {
    expect(postOutcome(fail('service', 'нельзя', 'dry-run-forbidden', 403), true, 'links')).toEqual({
      failed: 'нельзя',
      retry: false,
    });
    expect(postOutcome(fail('service', 'нет', 'not-found', 404), false, 'links')).toEqual({
      failed: 'нет',
      retry: false,
    });
  });

  it('other refusals keep «Повторить»; the kind defaults to the card', () => {
    expect(postOutcome(fail('service', 'ИИ молчит', 'ai-timeout', 504), false, 'links')).toEqual({
      failed: 'ИИ молчит',
      retry: true,
    });
    expect(postOutcome(busy('links-in-progress'), false)).toBe('busy');
  });
});
