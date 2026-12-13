import { describe, expect, it } from 'vitest';
import { stubFetch, TEST_TEXTS } from './testing';
import { StubService } from '../../dev/stubService';
import { Asking } from '../game/asking';
import { MemoryPending, SequenceEntropy } from '../game/askingTesting';
import type { AtlasApi } from '../game/ports';
import type { Result } from '../game/result';
import { InstantClock } from '../game/testing';
import { createAtlasApi } from './client';

const apiOver = (service: StubService, lose?: (method: string, path: string) => boolean): AtlasApi =>
  createAtlasApi({ texts: TEST_TEXTS, dryRun: false, fetch: stubFetch(service, lose) });

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected success, got ${result.error.kind}: ${result.error.message}`);
  return result.value;
}

const listing = (service: StubService, query: string) =>
  service.dispatch('GET', new URL(`http://sky/api/questions${query}`), {});

const SEND = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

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
    const service = new StubService();
    const api = apiOver(service);
    const first = value(await api.ask('Почему светит Солнце?', SEND(1)));
    const newer = value(await api.ask('Другой вопрос', SEND(2)));
    const listedBefore = JSON.stringify(listing(service, '?size=200').body);
    const continued = value(await api.askNext(first.id, 1, SEND(3), first.next[0] ?? ''));
    // The row of the suggestion is older than both questions, yet the answer is the newest in the list.
    expect(continued.id).toBeGreaterThan(first.id);
    expect(listedBefore).not.toContain(`"id":${String(continued.id)},`);
    expect(continued.askedAt).toBeGreaterThan(newer.askedAt);
    const listed = listing(service, '').body;
    expect(Array.isArray(listed) && listed[0]).toMatchObject({ id: continued.id });
    // The second time, with a send of its own, it is a new row.
    const again = value(await api.askNext(first.id, 1, SEND(4), first.next[0] ?? ''));
    expect(again.id).not.toBe(continued.id);
    expect(again.question).toBe(continued.question);
  });

  it('has suggestions with a double space, kept as they are', async () => {
    const api = apiOver(new StubService());
    const first = value(await api.ask('Вопрос', SEND(1)));
    expect(first.next.some((text) => text.includes('  '))).toBe(true);
    const spaced = first.next.findIndex((text) => text.includes('  '));
    const continued = value(
      await api.askNext(first.id, spaced === 0 ? 1 : spaced === 1 ? 2 : 3, SEND(2), first.next[spaced] ?? ''),
    );
    expect(continued.question).toBe(first.next[spaced]);
  });

  it('keeps a suggestion for a question of the old universe', async () => {
    const api = apiOver(new StubService());
    const old = value(await api.question(1));
    expect(old.next).toHaveLength(3);
  });
});

describe('finding the answer after a lost connection, on the stand-in', () => {
  const lostAfterServing = (method: string, path: string): boolean =>
    method === 'POST' && path.startsWith('/api/questions');

  it('finds an own question with extra spaces by the number, not the old question of the same text', async () => {
    const service = new StubService();
    value(await apiOver(service).ask('Старый  вопрос', SEND(1)));
    const api = apiOver(service, lostAfterServing);
    const lost = await api.ask('  Старый   вопрос  ', SEND(2));
    expect(lost.ok).toBe(false);
    const found = value(await api.bySubmission(SEND(2)));
    expect(found.question).toBe('Старый вопрос');
    expect(value(await api.bySubmission(SEND(1))).id).not.toBe(found.id);
  });

  it('finds a continuation written into an older row after a newer question', async () => {
    const service = new StubService();
    const plain = apiOver(service);
    const first = value(await plain.ask('Вопрос о свете', SEND(1)));
    value(await plain.ask('Вопрос о воде', SEND(2)));
    const api = apiOver(service, lostAfterServing);
    const spaced = first.next.findIndex((text) => text.includes('  '));
    expect((await api.askNext(first.id, spaced === 0 ? 1 : spaced === 1 ? 2 : 3, SEND(3), 'x')).ok).toBe(
      false,
    );
    expect(value(await api.bySubmission(SEND(3))).question).toBe(first.next[spaced]);
  });

  it('is what Asking does after the connection drops: the answer comes, the route is laid', async () => {
    const service = new StubService();
    const api = apiOver(service, lostAfterServing);
    const laid: number[] = [];
    const asking = new Asking(
      api,
      new InstantClock(),
      new MemoryPending(),
      {
        layRoute: (_sky, id) => {
          laid.push(id);
        },
      },
      new SequenceEntropy(),
    );
    await asking.ask('Что дальше?');
    expect(asking.answer.value?.question).toBe('Что дальше?');
    expect(laid).toHaveLength(1);
  });

  it('shows the service text when the AI fails, through the real client', async () => {
    const asking = new Asking(
      apiOver(new StubService()),
      new InstantClock(),
      new MemoryPending(),
      { layRoute: () => undefined },
      new SequenceEntropy(),
    );
    await asking.ask('здесь ошибка');
    expect(asking.failure.value).toEqual({
      reason: 'service',
      message: 'ИИ ответил не по форме; попробуйте ещё раз',
    });
  });
});
