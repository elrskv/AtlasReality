import { describe, expect, it, vi } from 'vitest';
import { AI_CALL_TIMEOUT_MS, createAtlasApi } from './client';
import { decodeArrival, decodeKnowledge, decodeProposed, decodeWritten } from './contract';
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

const viewJson = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 1,
  name: 'star 1',
  origin: 'ai',
  kind: null,
  largeAreas: [],
  generality: 3,
  areaNodes: [],
  articleStart: null,
  ways: [wayJson(7)],
  fogCount: 0,
  card: null,
  cardWriting: false,
  linksWriting: false,
  cardWritingP50Seconds: 8,
  ...overrides,
});

const proposedJson = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  ...viewJson({ ways: [wayJson(7), wayJson(null, { confirmed: false })] }),
  dry: true,
  ...overrides,
});

describe('linksWriting and confirmed in a read', () => {
  it('reads both and marks that the service knows the ask', () => {
    const view = decodeKnowledge(
      viewJson({ linksWriting: true, ways: [wayJson(7, { confirmed: false })] }),
      'k',
    );
    expect(view).toMatchObject({ linksWriting: true, linksAsk: true });
    expect(view.ways[0]?.confirmed).toBe(false);
    expect(decodeKnowledge(viewJson(), 'k')).toMatchObject({ linksWriting: false, linksAsk: true });
  });

  it('tolerates a missing linksWriting and a missing confirmed: no B004 yet', () => {
    const old = decodeKnowledge(
      without(viewJson({ ways: [without(wayJson(7), 'confirmed')] }), 'linksWriting'),
      'k',
    );
    expect(old).toMatchObject({ linksWriting: false, linksAsk: false });
    expect(old.ways[0]?.confirmed).toBe(false);
  });

  it('reads them inside an arrival and in the links of a card', () => {
    const card = {
      description: 'text',
      verification: 'ai_created',
      check: 'none',
      extended: false,
      corrections: [],
      mentions: [],
      links: [wayJson(7)],
    };
    const arrival = decodeArrival(
      { trail: { standingAt: 1, cameFrom: null }, knowledge: viewJson({ card }), firstVisit: false },
      'a',
    );
    expect(arrival.knowledge.card?.links[0]?.confirmed).toBe(true);
  });

  it('rejects a present field of a wrong type', () => {
    expect(() => decodeKnowledge(viewJson({ linksWriting: 'yes' }), 'k')).toThrow(DecodeError);
    expect(() => decodeKnowledge(viewJson({ linksWriting: null }), 'k')).toThrow(DecodeError);
    expect(() => decodeKnowledge(viewJson({ ways: [wayJson(7, { confirmed: 1 })] }), 'k')).toThrow(
      DecodeError,
    );
    expect(() => decodeKnowledge(viewJson({ ways: [wayJson(7, { confirmed: null })] }), 'k')).toThrow(
      DecodeError,
    );
  });
});

describe('decodeProposed, the answer of the links request', () => {
  it('accepts a null card, keeps the ways with a target and counts the others', () => {
    const proposed = decodeProposed(proposedJson(), 'p');
    expect(proposed.dry).toBe(true);
    expect(proposed.view.card).toBeNull();
    expect(proposed.view.ways.map((w) => w.to)).toEqual([7]);
    expect(proposed.untargeted).toBe(1);
    expect(proposed.view.ways[0]?.confirmed).toBe(true);
  });

  it('accepts a card (a star that has one) and a saved answer', () => {
    const card = {
      description: 'text',
      verification: 'ai_created',
      check: 'none',
      extended: false,
      corrections: [],
      mentions: [],
      links: [wayJson(7)],
    };
    const proposed = decodeProposed(proposedJson({ dry: false, ways: [wayJson(7)], card }), 'p');
    expect(proposed).toMatchObject({ dry: false, untargeted: 0, view: { card: { links: [{ to: 7 }] } } });
  });

  it('accepts a missing target only in a trial', () => {
    const saved = proposedJson({ dry: false });
    expect(() => decodeProposed(saved, 'p')).toThrow(DecodeError);
    expect(() => decodeProposed(proposedJson({ dry: false, ways: [wayJson(7)] }), 'p')).not.toThrow();
  });

  it('rejects a missing dry, a missing ways and a wrong type', () => {
    expect(() => decodeProposed(without(proposedJson(), 'dry'), 'p')).toThrow(DecodeError);
    expect(() => decodeProposed(without(proposedJson(), 'ways'), 'p')).toThrow(DecodeError);
    expect(() => decodeProposed(proposedJson({ linksWriting: 3 }), 'p')).toThrow(DecodeError);
    expect(() => decodeProposed(without(proposedJson(), 'card'), 'p')).toThrow(DecodeError);
  });
});

describe('decodeWritten, the untargeted count', () => {
  it('counts the ways of a card write that came without a target', () => {
    const card = {
      description: 'text',
      verification: 'ai_created',
      check: 'none',
      extended: false,
      corrections: [],
      mentions: [],
      links: [wayJson(null)],
    };
    expect(decodeWritten(proposedJson({ card }), 'w').untargeted).toBe(1);
  });
});

describe('proposeLinks', () => {
  const answered = (
    dryRun: boolean,
  ): { calls: { url: string; method: string }[]; api: ReturnType<typeof createAtlasApi> } => {
    const calls: { url: string; method: string }[] = [];
    const fetch: typeof globalThis.fetch = (input, init) => {
      calls.push({ url: typeof input === 'string' ? input : '', method: init?.method ?? 'GET' });
      return Promise.resolve(new Response(JSON.stringify(proposedJson({ dry: dryRun })), { status: 200 }));
    };
    return { calls, api: createAtlasApi({ dryRun, fetch, texts: TEST_TEXTS }) };
  };

  it('posts to the links address, with the dry mark on a trial page', async () => {
    const trial = answered(true);
    const result = await trial.api.proposeLinks(5);
    expect(trial.calls).toEqual([{ url: '/api/knowledge/5/links?dry=true', method: 'POST' }]);
    expect(result.ok && result.value.untargeted).toBe(1);
    const real = answered(false);
    await real.api.proposeLinks(5);
    expect(real.calls).toEqual([{ url: '/api/knowledge/5/links', method: 'POST' }]);
  });

  it('waits as long as for a card: the AI works', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetch: typeof globalThis.fetch = () =>
      Promise.resolve(new Response(JSON.stringify(proposedJson()), { status: 200 }));
    await createAtlasApi({ dryRun: true, fetch, texts: TEST_TEXTS }).proposeLinks(5);
    expect(timeout).toHaveBeenCalledWith(AI_CALL_TIMEOUT_MS);
    timeout.mockRestore();
  });
});
