import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { CardViews } from './cardViews';
import { KnowledgeBook } from './knowledgeBook';
import type { KnowledgeId, KnowledgeView } from '../core/model';
import { fail, ok, type Result } from '../core/result';
import { cardOf, knowledgeView, stubApi } from '../core/testing';

/** Let the answers of the stub reach the game. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
};

function setup(answer: (id: KnowledgeId) => Result<KnowledgeView> = (id) => ok(knowledgeView(id))): {
  views: CardViews;
  book: KnowledgeBook;
  wanted: ReturnType<typeof signal<KnowledgeId | null>>;
  asked: KnowledgeId[];
} {
  const asked: KnowledgeId[] = [];
  const book = new KnowledgeBook(
    stubApi({
      knowledge: (id) => {
        asked.push(id);
        return Promise.resolve(answer(id));
      },
    }),
  );
  const wanted = signal<KnowledgeId | null>(null);
  return { views: new CardViews(book, wanted), book, wanted, asked };
}

describe('CardViews', () => {
  it('is closed until a card is wanted', () => {
    expect(setup().views.state.value).toEqual({ status: 'closed' });
  });

  it('shows a star the book holds at once and still asks the service afresh', async () => {
    const { views, book, wanted, asked } = setup();
    await book.knowledge(1);
    asked.length = 0;
    wanted.value = 1;
    expect(views.state.value).toEqual({ status: 'shown', view: knowledgeView(1) });
    expect(asked).toEqual([1]);
  });

  it('keeps the held view when the fresh read fails', async () => {
    let healthy = true;
    const { views, book, wanted } = setup((id) => (healthy ? ok(knowledgeView(id)) : fail('offline', 'x')));
    await book.knowledge(1);
    healthy = false;
    wanted.value = 1;
    await settle();
    expect(views.state.value).toEqual({ status: 'shown', view: knowledgeView(1) });
  });

  it('does not read over a trial view pinned in the book', async () => {
    const asked: KnowledgeId[] = [];
    const spy = new KnowledgeBook(
      stubApi({
        knowledge: (id) => {
          asked.push(id);
          return Promise.resolve(ok(knowledgeView(id)));
        },
        writeCard: (id) =>
          Promise.resolve(ok({ view: knowledgeView(id, [], cardOf()), dry: true, untargeted: 0 })),
      }),
    );
    await spy.writeCard(4);
    const views = new CardViews(spy, signal<KnowledgeId | null>(4));
    await settle();
    expect(asked).toEqual([]);
    expect(views.state.value).toMatchObject({ status: 'shown', view: { trial: 'card' } });
  });

  it('asks for a star the book lacks once and remembers it for the moment', async () => {
    const { views, wanted, asked } = setup();
    wanted.value = 7;
    expect(views.state.value).toEqual({ status: 'loading' });
    await settle();
    expect(views.state.value).toEqual({ status: 'shown', view: knowledgeView(7) });
    wanted.value = null;
    wanted.value = 7;
    expect(views.state.value.status).toBe('shown');
    expect(asked).toEqual([7, 7]);
  });

  it('does not ask again while the answer is awaited', () => {
    const { views, wanted, asked } = setup();
    wanted.value = 7;
    wanted.value = null;
    wanted.value = 7;
    expect(asked).toEqual([7]);
    expect(views.state.value.status).toBe('loading');
  });

  it('says it failed, and asks again when the card is reopened', async () => {
    let healthy = false;
    const { views, wanted, asked } = setup((id) =>
      healthy ? ok(knowledgeView(id)) : fail('offline', 'нет связи'),
    );
    wanted.value = 7;
    await settle();
    expect(views.state.value).toEqual({ status: 'failed' });
    healthy = true;
    wanted.value = null;
    wanted.value = 7;
    await settle();
    expect(views.state.value.status).toBe('shown');
    expect(asked).toEqual([7, 7]);
  });

  it('keeps each failure with its own card, whichever answers last', async () => {
    const replies = new Map<KnowledgeId, () => void>();
    const book = new KnowledgeBook(
      stubApi({
        knowledge: (id) =>
          new Promise((resolve) => {
            replies.set(id, () => {
              resolve(fail('offline', 'нет связи'));
            });
          }),
      }),
    );
    const wanted = signal<KnowledgeId | null>(7);
    const views = new CardViews(book, wanted);
    wanted.value = 8;
    // The card of 8 fails first and is wanted; the older call of 7 fails after it.
    replies.get(8)?.();
    await settle();
    replies.get(7)?.();
    await settle();
    expect(views.state.value).toEqual({ status: 'failed' });
  });

  it('treats a thrown call as a failure', async () => {
    const book = new KnowledgeBook(stubApi({ knowledge: () => Promise.reject(new Error('boom')) }));
    const views = new CardViews(book, signal<KnowledgeId | null>(9));
    await settle();
    expect(views.state.value).toEqual({ status: 'failed' });
  });

  it('follows the book: a card accepted later replaces what is shown', async () => {
    const book = new KnowledgeBook(
      stubApi({
        knowledge: (id) => Promise.resolve(ok(knowledgeView(id))),
        writeCard: (id) =>
          Promise.resolve(ok({ view: knowledgeView(id, [], cardOf()), dry: false, untargeted: 0 })),
      }),
    );
    const views = new CardViews(book, signal<KnowledgeId | null>(2));
    await settle();
    expect(views.state.value).toEqual({ status: 'shown', view: knowledgeView(2) });
    await book.writeCard(2);
    expect(views.state.value).toMatchObject({ status: 'shown', view: { card: { description: 'text' } } });
  });

  it('shows a merged knowledge by the number the window was opened with', async () => {
    const { views, wanted } = setup(() => ok(knowledgeView(9)));
    wanted.value = 4;
    await settle();
    expect(views.state.value).toEqual({ status: 'shown', view: knowledgeView(9) });
  });

  it('stops reacting when disposed', () => {
    const { views, wanted, asked } = setup();
    views.dispose();
    wanted.value = 7;
    expect(asked).toEqual([]);
  });
});
