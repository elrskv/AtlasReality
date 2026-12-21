import { describe, expect, it, vi } from 'vitest';
import { createAtlasApi } from './client';
import { decodeArrival, decodeKnowledge, decodeWritten } from './contract';
import { DecodeError } from './decode';
import { TEST_TEXTS } from './testing';

const without = (json: Record<string, unknown>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(json).filter(([name]) => name !== key));

const wayJson = (to: number | null, overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  to,
  name: `star ${String(to)}`,
  kind: null,
  family: 'cause',
  label: 'причина',
  claim: 'одно предложение',
  status: 'theory',
  confirmed: true,
  ...overrides,
});

const cardJson = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  description: 'Текст про звезду.',
  verification: 'ai_created',
  check: 'pending',
  extended: false,
  corrections: ['Год исправлен.'],
  mentions: [{ start: 0, length: 5, to: 7 }],
  links: [wayJson(7)],
  ...overrides,
});

const viewJson = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 1,
  name: 'star 1',
  origin: 'wikipedia',
  kind: null,
  largeAreas: [],
  generality: 3,
  areaNodes: [],
  articleStart: null,
  ways: [wayJson(7)],
  fogCount: 0,
  card: cardJson(),
  cardWriting: false,
  cardWritingP50Seconds: 8.5,
  linksWriting: false,
  ...overrides,
});

const writtenJson = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  ...viewJson({ ways: [wayJson(7), wayJson(null)], card: cardJson({ links: [wayJson(7), wayJson(null)] }) }),
  dry: true,
  ...overrides,
});

describe('decodeKnowledge, the new fields of a read', () => {
  it('reads the card check, claims, statuses, mentions and the writing flags', () => {
    const view = decodeKnowledge(viewJson(), 'knowledge');
    expect(view.card).toMatchObject({
      check: 'pending',
      extended: false,
      corrections: ['Год исправлен.'],
      mentions: [{ start: 0, length: 5, to: 7 }],
    });
    expect(view.card?.links[0]).toMatchObject({ to: 7, claim: 'одно предложение', status: 'theory' });
    expect(view.ways[0]).toMatchObject({ claim: 'одно предложение', status: 'theory' });
    expect(view).toMatchObject({ cardWriting: false, cardWritingP50Seconds: 8.5, trial: null });
  });

  it('takes empty claim and status of a way made by the rule', () => {
    const view = decodeKnowledge(viewJson({ ways: [wayJson(7, { claim: null, status: null })] }), 'k');
    expect(view.ways[0]).toMatchObject({ claim: null, status: null });
  });

  it('rejects a link or a mention without a target in a read', () => {
    expect(() => decodeKnowledge(viewJson({ ways: [wayJson(null)] }), 'k')).toThrow(DecodeError);
    expect(() => decodeKnowledge(viewJson({ card: cardJson({ links: [wayJson(null)] }) }), 'k')).toThrow(
      DecodeError,
    );
    const mentions = [{ start: 0, length: 2, to: null }];
    expect(() => decodeKnowledge(viewJson({ card: cardJson({ mentions }) }), 'k')).toThrow(DecodeError);
  });

  it('rejects a missing required field', () => {
    for (const key of ['cardWriting', 'cardWritingP50Seconds']) {
      expect(() => decodeKnowledge(without(viewJson(), key), 'k')).toThrow(DecodeError);
    }
    for (const key of ['check', 'extended', 'corrections', 'mentions']) {
      expect(() => decodeKnowledge(viewJson({ card: without(cardJson(), key) }), 'k')).toThrow(DecodeError);
    }
    for (const key of ['claim', 'status']) {
      expect(() => decodeKnowledge(viewJson({ ways: [without(wayJson(7), key)] }), 'k')).toThrow(DecodeError);
    }
  });

  it('knows the five checks and rejects another', () => {
    for (const check of ['pending', 'deferred', 'done', 'failed', 'none']) {
      expect(decodeKnowledge(viewJson({ card: cardJson({ check }) }), 'k').card?.check).toBe(check);
    }
    expect(() => decodeKnowledge(viewJson({ card: cardJson({ check: 'later' }) }), 'k')).toThrow(DecodeError);
  });

  it('knows the four statuses and draws an unknown one as none', () => {
    for (const status of ['established', 'theory', 'hypothesis', 'interpretation']) {
      expect(decodeKnowledge(viewJson({ ways: [wayJson(7, { status })] }), 'k').ways[0]?.status).toBe(status);
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(
      decodeKnowledge(viewJson({ ways: [wayJson(7, { status: 'rumour' })] }), 'k').ways[0]?.status,
    ).toBeNull();
    warn.mockRestore();
  });

  it('is read the same inside an arrival', () => {
    const arrival = decodeArrival(
      { trail: { standingAt: 1, cameFrom: null }, knowledge: viewJson(), firstVisit: true },
      'a',
    );
    expect(arrival.knowledge.card?.check).toBe('pending');
  });
});

describe('decodeWritten', () => {
  it('accepts a link and a mention with no target and keeps them on the card only', () => {
    const written = decodeWritten(
      writtenJson({
        card: cardJson({
          links: [wayJson(7), wayJson(null)],
          mentions: [
            { start: 0, length: 5, to: 7 },
            { start: 6, length: 3, to: null },
          ],
        }),
      }),
      'written',
    );
    expect(written.dry).toBe(true);
    expect(written.view.ways.map((way) => way.to)).toEqual([7]);
    expect(written.view.card?.links.map((link) => link.to)).toEqual([7, null]);
    expect(written.view.card?.mentions.map((m) => m.to)).toEqual([7, null]);
    expect(written.view.trial).toBeNull();
  });

  it('reads a saved answer whose links all lead somewhere', () => {
    const saved = cardJson({ links: [wayJson(7)], mentions: [{ start: 0, length: 5, to: 7 }] });
    const written = decodeWritten(writtenJson({ dry: false, ways: [wayJson(7)], card: saved }), 'written');
    expect(written).toMatchObject({ dry: false, view: { ways: [{ to: 7 }] } });
    expect(written.view.card?.links.map((link) => link.to)).toEqual([7]);
  });

  it('rejects a written answer without a card', () => {
    expect(() => decodeWritten(writtenJson({ card: null }), 'w')).toThrow(DecodeError);
    expect(() => decodeWritten(writtenJson({ dry: false, ways: [], card: null }), 'w')).toThrow(DecodeError);
  });

  it('rejects an empty target in a saved answer: only a trial may have one', () => {
    const fine = cardJson({ links: [wayJson(7)], mentions: [] });
    const saved = (overrides: Record<string, unknown>): Record<string, unknown> =>
      writtenJson({ dry: false, ways: [wayJson(7)], card: fine, ...overrides });
    expect(() => decodeWritten(saved({ ways: [wayJson(null)] }), 'w')).toThrow(DecodeError);
    expect(() =>
      decodeWritten(saved({ card: cardJson({ links: [wayJson(null)], mentions: [] }) }), 'w'),
    ).toThrow(DecodeError);
    const mentions = [{ start: 0, length: 2, to: null }];
    expect(() => decodeWritten(saved({ card: cardJson({ links: [wayJson(7)], mentions }) }), 'w')).toThrow(
      DecodeError,
    );
  });

  it('rejects an answer without dry, or without the knowledge fields', () => {
    expect(() => decodeWritten(without(writtenJson(), 'dry'), 'w')).toThrow(DecodeError);
    expect(() => decodeWritten(without(writtenJson(), 'cardWriting'), 'w')).toThrow(DecodeError);
    const noCheck = without(cardJson(), 'check');
    expect(() => decodeWritten(writtenJson({ card: noCheck }), 'w')).toThrow(DecodeError);
  });
});

describe('writeCard and writeMore', () => {
  const answered = (): {
    calls: { url: string; method: string }[];
    api: ReturnType<typeof createAtlasApi>;
  } => {
    const calls: { url: string; method: string }[] = [];
    const fetch: typeof globalThis.fetch = (input, init) => {
      calls.push({ url: typeof input === 'string' ? input : '', method: init?.method ?? 'GET' });
      return Promise.resolve(new Response(JSON.stringify(writtenJson()), { status: 200 }));
    };
    return { calls, api: createAtlasApi({ dryRun: true, fetch, texts: TEST_TEXTS }) };
  };

  it('posts to the card and to the extension, with the dry mark on a trial page', async () => {
    const { calls, api } = answered();
    const card = await api.writeCard(5);
    const more = await api.writeMore(5);
    expect(calls).toEqual([
      { url: '/api/knowledge/5/card?dry=true', method: 'POST' },
      { url: '/api/knowledge/5/card/more?dry=true', method: 'POST' },
    ]);
    expect(card.ok && card.value.dry).toBe(true);
    expect(more.ok).toBe(true);
  });
});
