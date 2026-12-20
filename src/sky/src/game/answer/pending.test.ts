import { describe, expect, it } from 'vitest';
import { answered, apiOver, refused } from './askingTesting';
import {
  findAfterFailure,
  findAnswer,
  SEARCH_EVERY_MS,
  SEARCH_FOR_MS,
  SEARCH_LEAST_LOOK_MS,
  type PendingQuestion,
} from './pending';
import type { AtlasApi } from '../core/ports';
import { fail, ok } from '../core/result';
import { InstantClock } from '../core/testing';

const pending = (sentAt = 0): PendingQuestion => ({
  number: 'n-1',
  sent: { kind: 'own', text: 'вопрос' },
  sentAt,
});

/** A service that answers each look with the next of `replies`, and the last one again. */
function replying(replies: readonly Awaited<ReturnType<AtlasApi['bySubmission']>>[]) {
  const asked: string[] = [];
  const api = apiOver({
    bySubmission: (number) => {
      asked.push(number);
      return Promise.resolve(replies[Math.min(asked.length, replies.length) - 1] ?? fail('offline', 'нет'));
    },
  });
  return { api, asked };
}

describe('findAnswer', () => {
  it('finds the answer on the first look, asking by the number of the send', async () => {
    const row = answered(5, 'вопрос', 200);
    const { api, asked } = replying([ok(row)]);
    const clock = new InstantClock();
    expect(await findAnswer(api, clock, pending())).toEqual({ ok: true, value: row });
    expect(asked).toEqual(['n-1']);
    expect(clock.waits).toEqual([]);
  });

  it('keeps looking every 3 seconds while the service says 404 or 409', async () => {
    const row = answered(5, 'вопрос', 200);
    const { api } = replying([
      refused(404, 'not-found', 'нет'),
      refused(409, 'question-in-progress', 'ещё пишется'),
      refused(404, 'not-found', 'нет'),
      ok(row),
    ]);
    const clock = new InstantClock();
    const found = await findAnswer(api, clock, pending());
    expect(found).toEqual({ ok: true, value: row });
    expect(clock.waits).toEqual([SEARCH_EVERY_MS, SEARCH_EVERY_MS, SEARCH_EVERY_MS]);
  });

  it('keeps looking when the connection is lost or the reply cannot be read', async () => {
    const row = answered(5, 'вопрос', 200);
    const { api } = replying([fail('offline', 'нет связи'), fail('service', 'не по форме'), ok(row)]);
    const clock = new InstantClock();
    expect(await findAnswer(api, clock, pending())).toEqual({ ok: true, value: row });
    expect(clock.waits).toEqual([SEARCH_EVERY_MS, SEARCH_EVERY_MS]);
  });

  it('returns any other error of the service as final, at once', async () => {
    for (const status of [400, 403, 422, 500, 502]) {
      const bad = refused(status, 'x', 'текст сервиса');
      const clock = new InstantClock();
      expect(await findAnswer(replying([bad]).api, clock, pending())).toEqual(bad);
      expect(clock.waits).toEqual([]);
    }
  });

  it('gives up 200 seconds after the send', async () => {
    const clock = new InstantClock();
    clock.time = 5_000;
    const { api } = replying([refused(404, 'not-found', 'нет')]);
    expect(await findAnswer(api, clock, pending(5_000))).toBeNull();
    expect(clock.time).toBeGreaterThanOrEqual(5_000 + SEARCH_FOR_MS);
    expect(clock.time).toBeLessThan(5_000 + SEARCH_FOR_MS + SEARCH_EVERY_MS);
  });

  it('keeps the 200 seconds when each look takes time: waits and looks get only the time left', async () => {
    const clock = new InstantClock();
    const timeouts: number[] = [];
    const api = apiOver({
      bySubmission: (_number, timeoutMs) => {
        timeouts.push(timeoutMs ?? Infinity);
        clock.time += 2_500;
        return Promise.resolve(refused(404, 'not-found', 'нет'));
      },
    });
    expect(await findAnswer(api, clock, pending(0))).toBeNull();
    expect(clock.time).toBeLessThanOrEqual(SEARCH_FOR_MS + SEARCH_LEAST_LOOK_MS + 2_500);
    expect(clock.waits.every((ms) => ms <= SEARCH_EVERY_MS)).toBe(true);
    // Every look is given no more than what was left of the window when it started (at least 1 s).
    let at = 0;
    timeouts.forEach((timeout, i) => {
      expect(timeout).toBe(Math.max(SEARCH_FOR_MS - at, SEARCH_LEAST_LOOK_MS));
      at += 2_500 + (clock.waits[i] ?? 0);
    });
  });

  it('looks at once after a 5xx reload and gives up 200 seconds from the reload, not from after the wait', async () => {
    const clock = new InstantClock();
    clock.time = 500_000;
    const { api, asked } = replying([refused(409, 'question-in-progress', 'пишется')]);
    expect(await findAfterFailure(api, clock, pending(0))).toBeNull();
    expect(asked.length).toBeGreaterThan(2);
    expect(clock.time).toBeGreaterThanOrEqual(500_000 + SEARCH_FOR_MS);
    expect(clock.time).toBeLessThan(500_000 + SEARCH_FOR_MS + SEARCH_EVERY_MS);
  });

  it('keeps the window from the reload when the first look itself takes time', async () => {
    const clock = new InstantClock();
    clock.time = 500_000;
    let looks = 0;
    const api = apiOver({
      bySubmission: () => {
        looks += 1;
        // The first look times out after 30 s (no connection); the rest are quick.
        if (looks === 1) clock.time += 30_000;
        return Promise.resolve(fail('offline', 'нет связи'));
      },
    });
    expect(await findAfterFailure(api, clock, pending(0))).toBeNull();
    expect(clock.time).toBeGreaterThanOrEqual(500_000 + SEARCH_FOR_MS);
    expect(clock.time).toBeLessThan(500_000 + SEARCH_FOR_MS + SEARCH_EVERY_MS);
  });

  it('looks once more when the page is reloaded after the window has passed', async () => {
    const clock = new InstantClock();
    clock.time = 1_000_000;
    const { api, asked } = replying([refused(404, 'not-found', 'нет')]);
    expect(await findAnswer(api, clock, pending(0))).toBeNull();
    expect(asked).toHaveLength(1);
    expect(clock.waits).toEqual([]);
  });
});
