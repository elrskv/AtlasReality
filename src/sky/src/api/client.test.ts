import { describe, expect, it, vi } from 'vitest';
import { StubService } from '../../dev/stubService';
import type { AtlasApi } from '../game/ports';
import type { Result } from '../game/result';
import { createAtlasApi } from './client';
import { decodeAnswer } from './contract';
import { API_TEXT } from './text';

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
  createAtlasApi({ dryRun, fetch: stubFetch(service) });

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
    const list = value(await api.questions());
    expect(list[0]?.question).toBe('Откуда берутся звёзды?');
  });

  it('reads a question asked before the product: no next questions', () => {
    const old = { id: 1, question: 'q', answer: 'a', route: [], next: [], askedAt: '2026-12-01T10:00:00Z' };
    expect(decodeAnswer(old, 'answer').next).toEqual([]);
    expect(() => decodeAnswer({ ...old, next: ['one'] }, 'answer')).toThrow();
  });

  it('keeps no question and no visit in a dry run, but moves the trail as the session does', async () => {
    const service = new StubService();
    value(await apiOver(service, true).ask('Пробный вопрос'));
    expect(value(await apiOver(service, true).fly(29)).firstVisit).toBe(true);
    const list = value(await apiOver(service).questions());
    expect(list.some((q) => q.question === 'Пробный вопрос')).toBe(false);
    expect(value(await apiOver(service).trail()).standingAt).toBe(29);
    expect(value(await apiOver(service).fly(29)).firstVisit).toBe(true);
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

  it("passes the service's own text when the AI fails", async () => {
    const result = await apiOver().ask('здесь будет ошибка');
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'service',
        message: 'ИИ ответил не по форме; попробуйте ещё раз',
        code: 'ai-bad-answer',
      },
    });
  });

  it('reports a lost connection as offline', async () => {
    const api = createAtlasApi({ dryRun: false, fetch: () => Promise.reject(new TypeError('failed')) });
    expect(await api.sky()).toEqual({
      ok: false,
      error: { kind: 'offline', message: API_TEXT.offline, code: null },
    });
  });

  it('refuses an answer of the wrong shape', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const api = createAtlasApi({
      dryRun: false,
      fetch: () => Promise.resolve(new Response(JSON.stringify({ constellations: 'nope' }))),
    });
    expect(await api.sky()).toEqual({
      ok: false,
      error: { kind: 'service', message: API_TEXT.malformed, code: null },
    });
    expect(quiet).toHaveBeenCalledOnce();
    quiet.mockRestore();
  });
});
