import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeKnowledge, decodeSky } from './contract';
import { call, type Request } from './http';
import { TEST_TEXTS } from './testing';

const answering =
  (status: number, body: string): typeof fetch =>
  () =>
    Promise.resolve(new Response(body, { status }));

const get = <T>(decode: Request<T>['decode']): Request<T> => ({
  method: 'GET',
  path: '/api/test',
  decode,
  timeoutMs: 1_000,
});

const star = (kind: unknown): unknown => ({
  id: 1,
  name: 'Свет',
  kind,
  largeArea: null,
  generality: 3,
  visited: false,
});

const knowledge = {
  id: 1,
  name: 'Свет',
  origin: 'wikipedia',
  kind: 'natural_object',
  largeAreas: ['physics'],
  generality: 1,
  areaNodes: [],
  articleStart: null,
  ways: [],
  fogCount: 0,
  card: null,
  cardWriting: false,
  cardWritingP50Seconds: 8,
  linksWriting: false,
};

describe('call', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts a gateway with no answer from the service as offline', async () => {
    const result = await call(
      { texts: TEST_TEXTS, dryRun: false, fetch: answering(502, '') },
      get(decodeSky),
    );
    expect(result).toEqual({
      ok: false,
      error: { kind: 'offline', message: TEST_TEXTS.offline, code: null },
    });
  });

  it('keeps an error from the service that has no ProblemDetails body', async () => {
    const result = await call(
      { texts: TEST_TEXTS, dryRun: false, fetch: answering(500, 'Internal Server Error') },
      get(decodeSky),
    );
    expect(result).toEqual({
      ok: false,
      error: { kind: 'service', message: TEST_TEXTS.serviceError, code: null, status: 500 },
    });
  });

  it('gives a call a time limit', async () => {
    let signal: AbortSignal | null | undefined;
    const fetch: typeof globalThis.fetch = (_input, init) => {
      signal = init?.signal;
      return Promise.reject(new DOMException('timed out', 'TimeoutError'));
    };
    const result = await call({ texts: TEST_TEXTS, dryRun: false, fetch }, get(decodeSky));
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(result.ok ? null : result.error.kind).toBe('offline');
  });

  it('adds dry=true to writing calls only', async () => {
    const urls: string[] = [];
    const fetch: typeof globalThis.fetch = (input) => {
      urls.push(typeof input === 'string' ? input : '?');
      return Promise.resolve(new Response('{}', { status: 500 }));
    };
    await call({ texts: TEST_TEXTS, dryRun: true, fetch }, get(decodeSky));
    await call({ texts: TEST_TEXTS, dryRun: true, fetch }, { ...get(decodeSky), method: 'POST' });
    expect(urls).toEqual(['/api/test', '/api/test?dry=true']);
  });

  it('draws an unknown kind as unknown, with one warning per code', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const sky = JSON.stringify({
      constellations: [],
      stars: [star('comet'), star('comet')],
      standingAt: null,
    });
    const result = await call(
      { texts: TEST_TEXTS, dryRun: false, fetch: answering(200, sky) },
      get(decodeSky),
    );
    expect(result.ok && result.value.stars.map((s) => s.kind)).toEqual([null, null]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('refuses a missing field rather than reading it as null', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const withoutCard = Object.fromEntries(Object.entries(knowledge).filter(([key]) => key !== 'card'));
    const result = await call(
      { texts: TEST_TEXTS, dryRun: false, fetch: answering(200, JSON.stringify(withoutCard)) },
      get(decodeKnowledge),
    );
    expect(result.ok ? null : result.error.message).toBe(TEST_TEXTS.malformed);
    const whole = await call(
      { texts: TEST_TEXTS, dryRun: false, fetch: answering(200, JSON.stringify(knowledge)) },
      get(decodeKnowledge),
    );
    expect(whole.ok).toBe(true);
  });

  it('refuses a date-time without a zone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { instant } = await import('./decode');
    expect(() => instant('2026-12-09T10:00:00', 'at')).toThrow('a date-time with a zone');
    expect(instant('2026-12-09T10:00:00Z', 'at')).toBe(Date.UTC(2026, 11, 9, 10));
  });

  it('lets a bug in a decoder fail loudly instead of passing for offline', async () => {
    const broken: Request<never>['decode'] = () => {
      throw new TypeError('bug');
    };
    await expect(
      call({ texts: TEST_TEXTS, dryRun: false, fetch: answering(200, '{}') }, get(broken)),
    ).rejects.toThrow('bug');
  });
});

describe('error texts by code', () => {
  const run = async (body: unknown): Promise<string | null> => {
    const result = await call(
      { texts: TEST_TEXTS, dryRun: false, fetch: answering(409, JSON.stringify(body)) },
      get(decodeSky),
    );
    return result.ok ? null : result.error.message;
  };

  it('uses the locale text of a known code when the service gave no text', async () => {
    expect(await run({ type: 'nothing-behind' })).toBe('nothing behind text');
  });
  it('uses the service text when it gave one, and a generic one for an unknown code without text', async () => {
    expect(await run({ type: 'something-new', detail: 'своё' })).toBe('своё');
    expect(await run({ type: 'something-new' })).toBe(TEST_TEXTS.serviceError);
  });

  it("passes the service's detail as it is, even for a code the locale has a text for", async () => {
    expect(await run({ type: 'nothing-behind', detail: '  Позади ничего нет.  ' })).toBe(
      '  Позади ничего нет.  ',
    );
  });

  it("exposes the service's own text as `detail`, and none when the service gave none", async () => {
    const detailOf = async (status: number, body: unknown): Promise<string | undefined> => {
      const result = await call(
        { texts: TEST_TEXTS, dryRun: false, fetch: answering(status, JSON.stringify(body)) },
        get(decodeSky),
      );
      return result.ok ? undefined : result.error.detail;
    };
    expect(await detailOf(500, { detail: 'Сервис упал' })).toBe('Сервис упал');
    expect(await detailOf(500, { type: 'nothing-behind' })).toBeUndefined();
    expect(await detailOf(500, { detail: '  ' })).toBeUndefined();
  });

  it('falls back to the locale only when the service gave no text: an empty detail, no ProblemDetails', async () => {
    expect(await run({ type: 'nothing-behind', detail: '' })).toBe('nothing behind text');
    expect(await run({ type: 'something-new', detail: '  ' })).toBe(TEST_TEXTS.serviceError);
    const plain = await call(
      { texts: TEST_TEXTS, dryRun: false, fetch: answering(409, '"just a string"') },
      get(decodeSky),
    );
    expect(plain.ok ? null : plain.error.message).toBe(TEST_TEXTS.serviceError);
  });

  it('sends the headers of the request, the content type of a body besides', async () => {
    const sent: Headers[] = [];
    const fetch: typeof globalThis.fetch = (_input, init) => {
      sent.push(new Headers(init?.headers));
      return Promise.resolve(new Response('{}', { status: 500 }));
    };
    const post: Request<unknown> = {
      ...get(decodeSky),
      method: 'POST',
      body: { question: 'q' },
      headers: { 'Idempotency-Key': 'abc' },
    };
    await call({ texts: TEST_TEXTS, dryRun: false, fetch }, post);
    await call({ texts: TEST_TEXTS, dryRun: false, fetch }, get(decodeSky));
    expect(sent[0]?.get('Idempotency-Key')).toBe('abc');
    expect(sent[0]?.get('Content-Type')).toBe('application/json');
    expect(sent[1]?.get('Idempotency-Key')).toBeNull();
  });
});
