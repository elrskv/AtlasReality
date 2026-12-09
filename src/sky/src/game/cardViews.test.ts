import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { CardViews } from './cardViews';
import type { KnowledgeId, KnowledgeView } from './model';
import { fail, ok, type Result } from './result';
import { knowledgeView, stubApi } from './testing';

/** Let the answers of the stub reach the game. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

function setup(answer: (id: KnowledgeId) => Result<KnowledgeView> = (id) => ok(knowledgeView(id))): {
  views: CardViews;
  wanted: ReturnType<typeof signal<KnowledgeId | null>>;
  current: ReturnType<typeof signal<KnowledgeView | null>>;
  asked: KnowledgeId[];
} {
  const asked: KnowledgeId[] = [];
  const api = stubApi({
    knowledge: (id) => {
      asked.push(id);
      return Promise.resolve(answer(id));
    },
  });
  const wanted = signal<KnowledgeId | null>(null);
  const current = signal<KnowledgeView | null>(knowledgeView(1));
  return { views: new CardViews(api, wanted, current), wanted, current, asked };
}

describe('CardViews', () => {
  it('is closed until a card is wanted', () => {
    expect(setup().views.state.value).toEqual({ status: 'closed' });
  });

  it('shows the current star from the journey without asking the service', () => {
    const { views, wanted, current, asked } = setup();
    wanted.value = 1;
    expect(views.state.value).toEqual({ status: 'shown', view: current.value });
    expect(asked).toEqual([]);
  });

  it('asks for a foreign star once and remembers it', async () => {
    const { views, wanted, asked } = setup();
    wanted.value = 7;
    expect(views.state.value).toEqual({ status: 'loading' });
    await settle();
    expect(views.state.value).toEqual({ status: 'shown', view: knowledgeView(7) });
    wanted.value = null;
    wanted.value = 7;
    expect(views.state.value.status).toBe('shown');
    expect(asked).toEqual([7]);
  });

  it('does not ask again while the answer is awaited, even when the journey moves on', () => {
    const { views, wanted, current, asked } = setup();
    wanted.value = 7;
    current.value = knowledgeView(2);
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
    const api = stubApi({
      knowledge: (id) =>
        new Promise((resolve) => {
          replies.set(id, () => {
            resolve(fail('offline', 'нет связи'));
          });
        }),
    });
    const wanted = signal<KnowledgeId | null>(7);
    const views = new CardViews(api, wanted, signal(null));
    wanted.value = 8;
    // The card of 8 fails first and is wanted; the older call of 7 fails after it.
    replies.get(8)?.();
    await settle();
    replies.get(7)?.();
    await settle();
    expect(views.state.value).toEqual({ status: 'failed' });
  });

  it('treats a thrown call as a failure', async () => {
    const api = stubApi({ knowledge: () => Promise.reject(new Error('boom')) });
    const wanted = signal<KnowledgeId | null>(9);
    const views = new CardViews(api, wanted, signal(null));
    await settle();
    expect(views.state.value).toEqual({ status: 'failed' });
  });

  it('shows the new current star when the card of the star flown to was wanted', () => {
    const { views, wanted, current } = setup();
    wanted.value = 2;
    current.value = knowledgeView(2);
    expect(views.state.value).toEqual({ status: 'shown', view: current.value });
  });

  it('stops reacting when disposed', () => {
    const { views, wanted, asked } = setup();
    views.dispose();
    wanted.value = 7;
    expect(asked).toEqual([]);
  });
});
