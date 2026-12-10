import { describe, expect, it, vi } from 'vitest';
import { StubService } from '../../dev/stubService';
import type { AtlasApi } from '../game/ports';
import type { Result } from '../game/result';
import { createAtlasApi } from './client';
import { decodeAnswer } from './contract';
import { TEST_TEXTS } from './testing';

/** `fetch` served by the stand-in service in memory: the same code the dev server uses. */
function stubFetch(service: StubService): typeof fetch {
  return (input, init) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      'http://sky',
    );
    const raw = typeof init?.body === 'string' ? init.body : '{}';
    const parsed: unknown = JSON.parse(raw);
    const body =
      typeof parsed === 'object' && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {};
    const reply = service.dispatch(init?.method ?? 'GET', url, body);
    return Promise.resolve(new Response(JSON.stringify(reply.body), { status: reply.status }));
  };
}

const apiOver = (service = new StubService(), dryRun = false): AtlasApi =>
  createAtlasApi({ dryRun, fetch: stubFetch(service), texts: TEST_TEXTS });

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected success, got ${result.error.kind}: ${result.error.message}`);
  return result.value;
}

describe('AtlasApi over the stand-in service', () => {
  it('reads the sky with its constellations and stars', async () => {
    const sky = value(await apiOver().sky());
    expect(sky.constellations).toHaveLength(3);
    expect(sky.constellations[0]?.steps).toEqual([24, 1, 3, 6, 4, 5]);
    expect(sky.stars.find((star) => star.id === 3)?.name).toBe('Рэлеевское рассеяние');
    expect(sky.standingAt).toBeNull();
  });

  it('reads a knowledge with a card: family-coloured ways and all links', async () => {
    const view = value(await apiOver().knowledge(5));
    expect(view.card?.links.length).toBeGreaterThan(view.ways.length);
    expect(view.ways.every((way) => way.family !== null)).toBe(true);
    expect(view.largeAreas).toEqual(['earth']);
  });

  it('reads a knowledge outside the registry: no article, no fog', async () => {
    const view = value(await apiOver().knowledge(30));
    expect(view.articleStart).toBeNull();
    expect(view.star.kind).toBeNull();
    expect(view.fogCount).toBe(0);
  });

  it('asks a question and finds it in the list afterwards', async () => {
    const api = apiOver();
    const answer = value(await api.ask('Откуда берутся звёзды?'));
    expect(answer.route.length).toBeGreaterThan(0);
    expect(answer.next).toHaveLength(3);
    const list = value(await api.questions(1, 20));
    expect(list[0]?.question).toBe('Откуда берутся звёзды?');
    expect(answer.verification).toBe('ai_created');
  });

  it('reads a question asked before the product: no next questions', () => {
    const old = {
      id: 1,
      question: 'q',
      answer: 'a',
      verification: 'ai_created',
      route: [],
      next: [],
      askedAt: '2026-12-01T10:00:00Z',
    };
    expect(decodeAnswer(old, 'answer').next).toEqual([]);
    expect(() => decodeAnswer({ ...old, next: ['one'] }, 'answer')).toThrow();
  });

  it('keeps no question and no visit in a dry run, but moves the trail as the session does', async () => {
    const service = new StubService();
    value(await apiOver(service, true).ask('Пробный вопрос'));
    expect(value(await apiOver(service, true).fly(29)).firstVisit).toBe(true);
    const list = value(await apiOver(service).questions(1, 20));
    expect(list.some((q) => q.question === 'Пробный вопрос')).toBe(false);
    expect(value(await apiOver(service).trail()).standingAt).toBe(29);
    expect(value(await apiOver(service).fly(29)).firstVisit).toBe(true);
  });

  it('asks a next question of a trial answer as a trial question of its own (BUG-009)', async () => {
    const service = new StubService();
    const api = apiOver(service, true);
    const answer = value(await api.ask('Пробный вопрос'));
    const suggested = answer.next[0];
    const next = value(await api.askNext(answer.id, 1));
    expect(next.question).toBe(suggested);
    const list = value(await apiOver(service).questions(1, 20));
    expect(list.some((q) => q.question === suggested)).toBe(false);
  });

  it('flies, writes the first visit once, and goes back', async () => {
    const api = apiOver();
    expect(value(await api.fly(29)).firstVisit).toBe(true);
    expect(value(await api.fly(28)).firstVisit).toBe(true);
    expect(value(await api.fly(29)).firstVisit).toBe(false);
    const back = value(await api.back());
    expect(back.trail.standingAt).toBe(28);
    expect(back.knowledge.star.id).toBe(28);
  });

  it('reads the list of questions page by page, newest first', async () => {
    const api = apiOver();
    value(await api.ask('Первый'));
    value(await api.ask('Второй'));
    expect(value(await api.questions(1, 1)).map((q) => q.question)).toEqual(['Второй']);
    expect(value(await api.questions(2, 1)).map((q) => q.question)).toEqual(['Первый']);
  });

  it('reads where a knowledge came from and how its card is checked', async () => {
    const carded = value(await apiOver().knowledge(5));
    expect(carded.origin).toBe('wikipedia');
    expect(carded.card?.verification).toBe('ai_created');
    expect(value(await apiOver().knowledge(30)).origin).toBe('ai');
  });

  it('refuses a level of checking the game does not know', () => {
    const answer = {
      id: 1,
      question: 'q',
      answer: 'a',
      verification: 'checked_somehow',
      route: [],
      next: [],
      askedAt: '2026-12-01T10:00:00Z',
    };
    expect(() => decodeAnswer(answer, 'answer')).toThrow(/verification/);
  });

  it("passes the service's own text when the AI fails", async () => {
    const result = await apiOver().ask('здесь будет ошибка');
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'service',
        message: 'ИИ ответил не по форме; попробуйте ещё раз',
        code: 'ai-bad-answer',
        status: 502,
      },
    });
  });

  it('reports a lost connection as offline', async () => {
    const api = createAtlasApi({
      dryRun: false,
      fetch: () => Promise.reject(new TypeError('failed')),
      texts: TEST_TEXTS,
    });
    expect(await api.sky()).toEqual({
      ok: false,
      error: { kind: 'offline', message: TEST_TEXTS.offline, code: null },
    });
  });

  it('refuses an answer of the wrong shape', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const api = createAtlasApi({
      texts: TEST_TEXTS,
      dryRun: false,
      fetch: () => Promise.resolve(new Response(JSON.stringify({ constellations: 'nope' }))),
    });
    expect(await api.sky()).toEqual({
      ok: false,
      error: { kind: 'service', message: TEST_TEXTS.malformed, code: null },
    });
    expect(quiet).toHaveBeenCalledOnce();
    quiet.mockRestore();
  });
});
