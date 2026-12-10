import { describe, expect, it } from 'vitest';
import { TEST_TEXTS } from './testing';
import { StubService } from '../../dev/stubService';
import { Asking } from '../game/asking';
import { MemoryPending } from '../game/askingTesting';
import { findAnswer } from '../game/pending';
import type { AtlasApi } from '../game/ports';
import type { Result } from '../game/result';
import { InstantClock } from '../game/testing';
import { createAtlasApi } from './client';

/** `fetch` served by the stand-in in memory; `lose` drops the response of a request after it was served. */
function stubFetch(service: StubService, lose: (method: string, path: string) => boolean = () => false) {
  const served: typeof fetch = (input, init) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      'http://sky',
    );
    const raw = typeof init?.body === 'string' ? init.body : '{}';
    const parsed: unknown = JSON.parse(raw);
    const body =
      typeof parsed === 'object' && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {};
    const method = init?.method ?? 'GET';
    const reply = service.dispatch(method, url, body);
    if (lose(method, url.pathname)) return Promise.reject(new TypeError('connection lost'));
    return Promise.resolve(new Response(JSON.stringify(reply.body), { status: reply.status }));
  };
  return served;
}

const apiOver = (service: StubService, lose?: (method: string, path: string) => boolean): AtlasApi =>
  createAtlasApi({ texts: TEST_TEXTS, dryRun: false, fetch: stubFetch(service, lose) });

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected success, got ${result.error.kind}: ${result.error.message}`);
  return result.value;
}

const listing = (service: StubService, query: string) =>
  service.dispatch('GET', new URL(`http://sky/api/questions${query}`), {});

describe('the stand-in list of questions, as B001 ListQuestions', () => {
  it('gives the first page of 50 when no parameters are given', () => {
    const service = new StubService();
    for (let i = 0; i < 55; i++) service.ask(`вопрос ${String(i)}`, false);
    const reply = listing(service, '');
    expect(reply.status).toBe(200);
    expect(Array.isArray(reply.body) && reply.body).toHaveLength(50);
  });

  it('refuses a page below 1, a size outside 1..200 and anything not a whole number', () => {
    const service = new StubService();
    for (const query of ['?size=0', '?size=201', '?page=0', '?page=-1', '?page=x', '?size=1.5', '?size=']) {
      const reply = listing(service, query);
      expect(reply.status, query).toBe(400);
      expect(reply.body).toMatchObject({ type: 'invalid-input', status: 400 });
    }
    expect(listing(service, '?size=200').status).toBe(200);
    expect(listing(service, '?page=1&size=1').status).toBe(200);
  });

  it('gives an empty page past the end', () => {
    expect(listing(new StubService(), '?page=9').body).toEqual([]);
  });
});

describe('continuations on the stand-in, as B001', () => {
  it('writes the first continuation into the suggested row, with the time of the answer', async () => {
    const api = apiOver(new StubService());
    const first = value(await api.ask('Почему светит Солнце?'));
    const newer = value(await api.ask('Другой вопрос'));
    const listed = value(await api.questions(1, 50)).map((q) => q.id);
    const continued = value(await api.askNext(first.id, 1));
    // The row of the suggestion is older than both questions, yet the answer is the newest in the list.
    expect(continued.id).toBeGreaterThan(first.id);
    expect(listed).not.toContain(continued.id);
    expect(continued.askedAt).toBeGreaterThan(newer.askedAt);
    expect(value(await api.questions(1, 50))[0]?.id).toBe(continued.id);
    // The second time it is a new row.
    const again = value(await api.askNext(first.id, 1));
    expect(again.id).not.toBe(continued.id);
    expect(again.question).toBe(continued.question);
  });

  it('has suggestions with a double space, kept as they are', async () => {
    const api = apiOver(new StubService());
    const first = value(await api.ask('Вопрос'));
    expect(first.next.some((text) => text.includes('  '))).toBe(true);
    const spaced = first.next.findIndex((text) => text.includes('  '));
    const continued = value(await api.askNext(first.id, spaced === 0 ? 1 : spaced === 1 ? 2 : 3));
    expect(continued.question).toBe(first.next[spaced]);
  });

  it('keeps a suggestion for a question of the old universe', async () => {
    const api = apiOver(new StubService());
    const old = value(await api.question(1));
    expect(old.next).toHaveLength(3);
  });
});

describe('finding the answer after a lost connection, on the stand-in', () => {
  it('finds an own question with extra spaces, answered while the connection was lost', async () => {
    const service = new StubService();
    const api = apiOver(service, (method, path) => method === 'POST' && path === '/api/questions');
    value(await apiOver(service).ask('Старый  вопрос'));
    const since = value(await api.questions(1, 1))[0]?.askedAt ?? null;
    const lost = await api.ask('  Старый   вопрос  ');
    expect(lost.ok).toBe(false);
    const found = await findAnswer(api, new InstantClock(), {
      kind: 'own',
      text: '  Старый   вопрос  ',
      since,
    });
    const answer = found === null ? null : value(found);
    // Not the old question of the same text: the new one.
    expect(answer?.askedAt).toBeGreaterThan(since ?? 0);
    expect(answer?.question).toBe('Старый вопрос');
  });

  it('finds a continuation written into an older row after a newer question', async () => {
    const service = new StubService();
    const plain = apiOver(service);
    const first = value(await plain.ask('Вопрос о свете'));
    value(await plain.ask('Вопрос о воде'));
    const api = apiOver(service, (method, path) => method === 'POST' && path.includes('/next/'));
    const since = value(await api.questions(1, 1))[0]?.askedAt ?? null;
    const spaced = first.next.findIndex((text) => text.includes('  '));
    const sent = spaced === 0 ? 1 : spaced === 1 ? 2 : 3;
    expect((await api.askNext(first.id, sent)).ok).toBe(false);
    const text = first.next[spaced] ?? '';
    const found = await findAnswer(api, new InstantClock(), { kind: 'next', text, since });
    expect(found === null ? null : value(found).question).toBe(text);
  });

  it('finds the first question on an empty sky: no mark to be newer than', async () => {
    // The stand-in always has questions; an empty list is the case of no mark.
    const service = new StubService();
    const api = apiOver(service, (method) => method === 'POST');
    expect((await api.ask('Самый первый')).ok).toBe(false);
    const found = await findAnswer(api, new InstantClock(), {
      kind: 'own',
      text: 'Самый первый',
      since: null,
    });
    expect(found === null ? null : value(found).question).toBe('Самый первый');
  });

  it('is what Asking does after the connection drops: the answer comes, the route is laid', async () => {
    const service = new StubService();
    const api = apiOver(service, (method, path) => method === 'POST' && path === '/api/questions');
    const laid: number[] = [];
    const asking = new Asking(api, new InstantClock(), new MemoryPending(), {
      layRoute: (_sky, id) => {
        laid.push(id);
      },
    });
    await asking.ask('Что дальше?');
    expect(asking.answer.value?.question).toBe('Что дальше?');
    expect(laid).toHaveLength(1);
  });

  it('shows the service text when the AI fails, through the real client', async () => {
    const asking = new Asking(apiOver(new StubService()), new InstantClock(), new MemoryPending(), {
      layRoute: () => undefined,
    });
    await asking.ask('здесь ошибка');
    expect(asking.failure.value).toEqual({
      reason: 'service',
      message: 'ИИ ответил не по форме; попробуйте ещё раз',
    });
  });
});
