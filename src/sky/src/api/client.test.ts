import { describe, expect, it, vi } from 'vitest';
import { StubService } from '../../dev/stubService';
import type { AtlasApi } from '../game/core/ports';
import type { Result } from '../game/core/result';
import { createAtlasApi } from './client';
import { decodeAnswer } from './contract';
import { stubFetch, TEST_TEXTS } from './testing';

const apiOver = (service = new StubService(), dryRun = false): AtlasApi =>
  createAtlasApi({ dryRun, fetch: stubFetch(service), texts: TEST_TEXTS });

const SUBMISSION = '3f2c1a9e-5b7d-4c11-8a02-6d9e0b1c2d3e';
const OTHER = '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const OTHER_LONG = '5d4c3b2a-9e8f-4d7c-9b6a-0f1e2d3c4b5a';

/** The questions the stand-in has asked, newest first: the service's list, read behind the api's back. */
const asked = (service: StubService): string[] => {
  const reply = service.dispatch('GET', new URL('http://sky/api/questions?size=200'), {});
  const rows: unknown = reply.body;
  if (!Array.isArray(rows)) throw new Error('the list is not an array');
  return rows.map((row: unknown) => {
    const question =
      typeof row === 'object' && row !== null ? Object.entries(row).find(([k]) => k === 'question') : null;
    return String(question?.[1]);
  });
};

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

  it('asks a question and finds it by the number of the send afterwards', async () => {
    const api = apiOver();
    const answer = value(await api.ask('Откуда берутся звёзды?', SUBMISSION));
    expect(answer.route.length).toBeGreaterThan(0);
    expect(answer.next).toHaveLength(3);
    expect(value(await api.bySubmission(SUBMISSION))).toEqual(answer);
    expect(answer.verification).toBe('ai_created');
  });

  it('sends the number of the send as Idempotency-Key, on both question calls and nowhere else', async () => {
    const seen: [string, string | null][] = [];
    const served = stubFetch(new StubService());
    const api = createAtlasApi({
      dryRun: false,
      texts: TEST_TEXTS,
      fetch: (input, init) => {
        seen.push([String(init?.method), new Headers(init?.headers).get('Idempotency-Key')]);
        return served(input, init);
      },
    });
    const first = value(await api.ask('Вопрос', SUBMISSION));
    value(await api.askNext(first.id, 1, OTHER));
    await api.bySubmission(SUBMISSION);
    await api.sky();
    expect(seen).toEqual([
      ['POST', SUBMISSION],
      ['POST', OTHER],
      ['GET', null],
      ['GET', null],
    ]);
  });

  it('gives the written question back for the same number, and the AI is asked once', async () => {
    const service = new StubService();
    const api = apiOver(service);
    const first = value(await api.ask('Вопрос', SUBMISSION));
    const again = value(await api.ask('Вопрос', SUBMISSION));
    expect(again).toEqual(first);
    expect(asked(service).filter((q) => q === 'Вопрос')).toHaveLength(1);
    // Another send of the same text is another question.
    expect(value(await api.ask('Вопрос', OTHER)).id).not.toBe(first.id);
  });

  it('answers 404 for a number with nothing written, 409 while it is written, 422 for another send', async () => {
    const service = new StubService();
    const api = apiOver(service);
    expect(await api.bySubmission(SUBMISSION)).toMatchObject({ ok: false, error: { status: 404 } });
    const request = '/api/questions {"question":"Вопрос"}';
    expect(service.startWriting(SUBMISSION, request)).toBeNull();
    expect(await api.bySubmission(SUBMISSION)).toMatchObject({
      ok: false,
      error: { status: 409, code: 'question-in-progress' },
    });
    // A second send of the same number, while the first is being answered: 409 for the same request,
    // 422 for another (B001, criterion 15a).
    expect(service.startWriting(SUBMISSION, request)).toMatchObject({
      status: 409,
      body: { type: 'question-in-progress' },
    });
    expect(service.startWriting(SUBMISSION, '/api/questions {"question":"Другой"}')).toMatchObject({
      status: 422,
      body: { type: 'submission-mismatch' },
    });
    // Only the request that holds the number lets it go.
    service.stopWriting(SUBMISSION, '/api/questions {"question":"Другой"}');
    expect(service.startWriting(SUBMISSION, request)).toMatchObject({ status: 409 });
    service.stopWriting(SUBMISSION, request);
    value(await api.ask('Вопрос', SUBMISSION));
    expect(await api.ask('Другой вопрос', SUBMISSION)).toMatchObject({
      ok: false,
      error: { status: 422, code: 'submission-mismatch' },
    });
    // A written number goes on, also twice at once: each send gets the written question back.
    expect(service.startWriting(SUBMISSION, request)).toBeNull();
    expect(service.startWriting(SUBMISSION, request)).toBeNull();
  });

  it('takes a send that differs only by spaces for the same request while it is answered (409, not 422)', () => {
    const service = new StubService();
    const post = (question: string): string =>
      service.sentAs('POST', new URL('http://stub/api/questions'), { question });
    expect(service.startWriting(SUBMISSION, post('Вопрос'))).toBeNull();
    expect(service.startWriting(SUBMISSION, post('  Вопрос \n'))).toMatchObject({ status: 409 });
    expect(service.startWriting(SUBMISSION, post('Другой'))).toMatchObject({ status: 422 });
    // Two long texts alike in their first 1 000 characters are two sends: the fingerprint is never cut.
    const long = 'а'.repeat(1_000);
    expect(service.startWriting(OTHER_LONG, post(`${long}1`))).toBeNull();
    expect(service.startWriting(OTHER_LONG, post(`${long}2`))).toMatchObject({ status: 422 });
    const next = (n: number): string =>
      service.sentAs('POST', new URL(`http://stub/api/questions/5/next/${String(n)}?dry=true`), {});
    expect(service.startWriting(OTHER, next(1))).toBeNull();
    expect(service.startWriting(OTHER, next(1))).toMatchObject({ status: 409 });
    expect(service.startWriting(OTHER, next(2))).toMatchObject({ status: 422 });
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
    value(await apiOver(service, true).ask('Пробный вопрос', SUBMISSION));
    expect(value(await apiOver(service, true).fly(29)).firstVisit).toBe(true);
    expect(asked(service)).not.toContain('Пробный вопрос');
    expect(value(await apiOver(service).trail()).standingAt).toBe(29);
    expect(value(await apiOver(service).fly(29)).firstVisit).toBe(true);
  });

  it('gives a next question’s 404 as it is, on a dry page too: it asks nothing else instead (clarification 18)', async () => {
    // Which answer the service did not keep is the game's to know (BUG-009): it sends such a next question
    // as a question of its own before it leaves.
    const service = new StubService();
    const answer = value(await apiOver(service, true).ask('Пробный вопрос', SUBMISSION));
    for (const api of [apiOver(service, true), apiOver(service)]) {
      const result = await api.askNext(answer.id, 1, OTHER);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error.status).toBe(404);
    }
    expect(asked(service)).not.toContain(answer.next[0]);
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
    const result = await apiOver().ask('здесь будет ошибка', SUBMISSION);
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'service',
        message: 'ИИ ответил не по форме; попробуйте ещё раз',
        code: 'ai-bad-answer',
        status: 502,
        detail: 'ИИ ответил не по форме; попробуйте ещё раз',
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
