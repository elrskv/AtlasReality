import { describe, expect, it } from 'vitest';
import { CardActions } from './cardActions';
import type { WritingInput } from './cardText';
import type { KnowledgeView } from '../core/model';
import { cardOf, knowledgeView, way } from '../core/testing';

function setup(view: KnowledgeView | undefined, phase: WritingInput['phase'] = 'none') {
  const events: string[] = [];
  const actions = new CardActions({
    close: () => events.push('close'),
    view: () => view,
    writing: {
      write: (id) => Promise.resolve(void events.push(`write ${String(id)}`)),
      more: (id) => Promise.resolve(void events.push(`more ${String(id)}`)),
      retry: (id) => Promise.resolve(void events.push(`retry ${String(id)}`)),
      writingInput: () => ({ phase, kind: 'card', error: null }),
    },
    propose: (id) => Promise.resolve(void events.push(`propose ${String(id)}`)),
    show: (id) => events.push(`show ${String(id)}`),
  });
  return { events, actions };
}

const bare = (overrides: Partial<KnowledgeView> = {}): KnowledgeView => ({
  ...knowledgeView(7, [], null),
  linksAsk: true,
  ...overrides,
});

describe('CardActions (clarifications 22–24)', () => {
  it('every writing press shuts the window first, before the service is asked', async () => {
    const s = setup(bare());
    await s.actions.write(7);
    await s.actions.more(7);
    await s.actions.retry(7);
    expect(s.events).toEqual(['close', 'write 7', 'close', 'more 7', 'close', 'retry 7']);
  });

  it('«Связи» of a star with ways shows them', async () => {
    const s = setup(knowledgeView(7, [way(2)], cardOf([])));
    await s.actions.links(7);
    expect(s.events).toEqual(['close', 'show 7']);
  });

  it('«Связи» of a star without a card and ways asks the AI', async () => {
    const s = setup(bare());
    await s.actions.links(7);
    expect(s.events).toEqual(['close', 'propose 7']);
  });

  it.each([
    ['a card without ways', bare({ card: cardOf([]) })],
    ['a service without B004', bare({ linksAsk: false })],
  ])('«Связи» of %s does nothing more', async (_, view) => {
    const s = setup(view);
    await s.actions.links(7);
    expect(s.events).toEqual(['close']);
  });

  it('does not ask the AI while any writing of the knowledge goes on, nor for an unknown star', async () => {
    const busy = setup(bare(), 'writing');
    await busy.actions.links(7);
    const unknown = setup(undefined);
    await unknown.actions.links(7);
    const card = setup(bare({ cardWriting: true }));
    await card.actions.links(7);
    const links = setup(bare({ linksWriting: true }));
    await links.actions.links(7);
    expect([...busy.events, ...unknown.events, ...card.events, ...links.events]).toEqual([
      'close',
      'close',
      'close',
      'close',
    ]);
  });
});
