import { describe, expect, it, vi } from 'vitest';
import { CHECK_AFTER_MS, type Clock } from '../../dev/stubCards';
import { StubService } from '../../dev/stubService';
import type { AtlasApi } from '../game/ports';
import type { Result } from '../game/result';
import { createAtlasApi } from './client';
import { TEST_TEXTS } from './testing';

/** A clock that moves only when told: a sleeping writing wakes when the time passes its end. */
function manualClock(): Clock & { advance(ms: number): void; sleeping(): number } {
  let now = 0;
  let waiting: { until: number; wake(): void }[] = [];
  return {
    now: () => now,
    sleep: (ms) =>
      new Promise((resolve) => {
        waiting.push({ until: now + ms, wake: resolve });
      }),
    advance: (ms) => {
      now += ms;
      const due = waiting.filter((entry) => entry.until <= now);
      waiting = waiting.filter((entry) => entry.until > now);
      for (const entry of due) entry.wake();
    },
    sleeping: () => waiting.length,
  };
}

/** `fetch` served by the stand-in service in memory, through its asynchronous entry. */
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
    return service
      .dispatchAsync(init?.method ?? 'GET', url, body)
      .then((reply) => new Response(JSON.stringify(reply.body), { status: reply.status }));
  };
}

const setup = (
  dryRun = false,
): { api: AtlasApi; clock: ReturnType<typeof manualClock>; service: StubService } => {
  const clock = manualClock();
  const service = new StubService(false, clock);
  return { api: createAtlasApi({ dryRun, fetch: stubFetch(service), texts: TEST_TEXTS }), clock, service };
};

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected success, got ${result.error.kind}: ${result.error.message}`);
  return result.value;
}

/** Stars of the stub's scenarios (see the top of dev/stubCards.ts): a fast card and a slow one. */
const FAST = 13; // Кислород
const SLOW = 2; // Оптика, 20 s

describe('the cards of the stand-in service', () => {
  it('writes a card, and a read then shows it, written once', async () => {
    const { api, clock } = setup();
    expect(value(await api.knowledge(FAST)).card).toBeNull();
    const writing = api.writeCard(FAST);
    await vi.waitFor(() => {
      expect(clock.sleeping()).toBe(1);
    });
    expect(value(await api.knowledge(FAST))).toMatchObject({ cardWriting: true, card: null });
    clock.advance(1_500);
    const answer = value(await writing);
    const written = answer.view;
    expect(answer.dry).toBe(false);
    expect(written.card?.description).toContain('Кислород');
    const read = value(await api.knowledge(FAST));
    expect(read.cardWriting).toBe(false);
    expect(read.card?.description).toBe(written.card?.description);
    expect(read.ways.length).toBeGreaterThan(0);
    // A repeat gives the written card at once: nothing sleeps.
    expect(value(await api.writeCard(FAST)).view.card?.description).toBe(written.card?.description);
    expect(clock.sleeping()).toBe(0);
  });

  it('answers a second press during the writing with 409 card-in-progress', async () => {
    const { api, clock } = setup();
    const writing = api.writeCard(SLOW);
    await vi.waitFor(() => {
      expect(clock.sleeping()).toBe(1);
    });
    const second = await api.writeCard(SLOW);
    expect(second).toMatchObject({ ok: false, error: { code: 'card-in-progress', status: 409 } });
    clock.advance(20_000);
    expect(value(await writing).view.card).not.toBeNull();
  });

  it('keeps nothing of a trial writing, and the read shows no writing', async () => {
    const { api, clock } = setup(true);
    const writing = api.writeCard(FAST);
    await vi.waitFor(() => {
      expect(clock.sleeping()).toBe(1);
    });
    expect(value(await api.knowledge(FAST)).cardWriting).toBe(false);
    clock.advance(1_500);
    const written = value(await writing);
    expect(written).toMatchObject({ dry: true, view: { cardWriting: false } });
    expect(written.view.card?.check).toBe('none');
    expect(written.view.card?.links.some((link) => link.to === null)).toBe(true);
    expect(value(await api.knowledge(FAST)).card).toBeNull();
    expect(await api.writeMore(FAST)).toMatchObject({ ok: false, error: { code: 'card-missing' } });
  });

  it('adds one paragraph with «Ещё», once', async () => {
    const { api, clock } = setup();
    expect(await api.writeMore(FAST)).toMatchObject({
      ok: false,
      error: { code: 'card-missing', status: 404 },
    });
    const first = api.writeCard(FAST);
    await vi.waitFor(() => {
      expect(clock.sleeping()).toBe(1);
    });
    clock.advance(1_500);
    const card = value(await first).view;
    const more = api.writeMore(FAST);
    await vi.waitFor(() => {
      expect(clock.sleeping()).toBe(1);
    });
    clock.advance(1_500);
    const extended = value(await more).view;
    expect(extended.card?.extended).toBe(true);
    expect(extended.card?.description.split('\n\n')).toHaveLength(2);
    expect(extended.card?.description.startsWith(card.card?.description ?? '?')).toBe(true);
    const again = value(await api.writeMore(FAST)).view;
    expect(again.card?.description).toBe(extended.card?.description);
    expect(clock.sleeping()).toBe(0);
  });

  it('turns the check from pending to done after the set time', async () => {
    const { api, clock } = setup();
    const writing = api.writeCard(FAST);
    await vi.waitFor(() => {
      expect(clock.sleeping()).toBe(1);
    });
    clock.advance(1_500);
    expect(value(await writing).view.card?.check).toBe('pending');
    clock.advance(CHECK_AFTER_MS);
    expect(value(await api.knowledge(FAST)).card).toMatchObject({
      check: 'done',
      verification: 'ai_verified',
    });
  });

  it('fails the first writing of a star with 502 and writes on the second', async () => {
    const { api, clock } = setup();
    const first = api.writeCard(8);
    await vi.waitFor(() => {
      expect(clock.sleeping()).toBe(1);
    });
    clock.advance(1_500);
    expect(await first).toMatchObject({ ok: false, error: { code: 'ai-bad-answer', status: 502 } });
    const second = api.writeCard(8);
    await vi.waitFor(() => {
      expect(clock.sleeping()).toBe(1);
    });
    clock.advance(1_500);
    expect(value(await second).view.card).not.toBeNull();
  });
});
