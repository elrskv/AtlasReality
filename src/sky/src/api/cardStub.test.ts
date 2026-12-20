import { describe, expect, it, vi } from 'vitest';
import { CHECK_AFTER_MS, type Clock } from '../../dev/stubCards';
import { StubService } from '../../dev/stubService';
import type { AtlasApi } from '../game/core/ports';
import type { Result } from '../game/core/result';
import { createAtlasApi } from './client';
import { TEST_TEXTS } from './testing';
import { KNOWLEDGE } from '../../dev/universe';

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

const idOf = (name: string): number => {
  const star = KNOWLEDGE.find((entry) => entry.name === name);
  if (star === undefined) throw new Error(`no star ${name}`);
  return star.id;
};

/** Waits for the one writing to sleep, lets `ms` pass, and gives its answer. */
async function finish<T>(clock: ReturnType<typeof manualClock>, pending: Promise<Result<T>>, ms: number) {
  await vi.waitFor(() => {
    expect(clock.sleeping()).toBe(1);
  });
  clock.advance(ms);
  return value(await pending);
}

const trialApi = (service: StubService): AtlasApi =>
  createAtlasApi({ dryRun: true, fetch: stubFetch(service), texts: TEST_TEXTS });

/** The universe's own cards (WITH_CARD), none of them a scenario star. */
const WITH_BASE_CARD = [1, 3, 5, 9, 15];

describe('the saved results and «Ещё» of the stand-in service', () => {
  it('returns a saved card, a continuation and the universe card with dry false even when asked to try', async () => {
    const { api, clock, service } = setup();
    const trial = trialApi(service);
    await finish(clock, api.writeCard(FAST), 1_500);
    expect(value(await trial.writeCard(FAST)).dry).toBe(false);
    expect(value(await trial.writeCard(WITH_BASE_CARD[2] ?? 5)).dry).toBe(false);
    await finish(clock, api.writeMore(FAST), 1_500);
    expect(value(await trial.writeMore(FAST)).dry).toBe(false);
    expect(clock.sleeping()).toBe(0);
  });

  it('marks as dry, and keeps nothing of, a continuation the trial itself wrote', async () => {
    const { api, clock, service } = setup();
    await finish(clock, api.writeCard(FAST), 1_500);
    const tried = await finish(clock, trialApi(service).writeMore(FAST), 1_500);
    expect(tried.dry).toBe(true);
    expect(tried.view.card?.extended).toBe(true);
    expect(value(await api.knowledge(FAST)).card?.extended).toBe(false);
  });

  it.each([false, true])(
    'goes on from the universe card with «Ещё», keeping its text and links (trial: %s)',
    async (isTrial) => {
      const { api, clock, service } = setup();
      const star = WITH_BASE_CARD[2] ?? 5;
      const original = value(await api.knowledge(star)).card;
      if (original === null) throw new Error('the star has no card');
      const answer = await finish(clock, (isTrial ? trialApi(service) : api).writeMore(star), 1_500);
      const card = answer.view.card;
      expect(answer.dry).toBe(isTrial);
      expect(card?.extended).toBe(true);
      expect(card?.description.startsWith(original.description)).toBe(true);
      expect(card?.description.length).toBeGreaterThan(original.description.length);
      expect(card?.mentions).toEqual(original.mentions);
      expect(card?.links.slice(0, original.links.length)).toEqual(original.links);
      expect(value(await api.knowledge(star)).card?.extended).toBe(!isTrial);
    },
  );

  it('adds at most two new links with «Ещё», at the end, and shows them as ways', async () => {
    const { api, clock } = setup();
    const first = (await finish(clock, api.writeCard(FAST), 1_500)).view.card;
    const more = (await finish(clock, api.writeMore(FAST), 1_500)).view;
    const links = more.card?.links ?? [];
    const before = first?.links ?? [];
    expect(links.length).toBeGreaterThan(before.length);
    expect(links.length - before.length).toBeLessThanOrEqual(2);
    expect(links.length).toBeLessThanOrEqual(8);
    expect(links.slice(0, before.length)).toEqual(before);
    const added = links.slice(before.length);
    for (const link of added) {
      expect(link.to).not.toBeNull();
      expect(before.some((old) => old.name === link.name)).toBe(false);
      expect(more.ways.some((way) => way.to === link.to)).toBe(true);
    }
    expect(more.ways.every((way) => links.some((link) => link.to === way.to))).toBe(true);
  });

  it('adds no link to a card that has the most links already', async () => {
    const { api, clock } = setup();
    const before = value(await api.knowledge(31)).card?.links.length ?? -1;
    const more = (await finish(clock, api.writeMore(31), 1_500)).view;
    expect(before).toBeGreaterThanOrEqual(8);
    expect(more.card?.links).toHaveLength(before);
  });

  it('does not bring back, with «Ещё», a link the check removed', async () => {
    const { api, clock } = setup();
    const thread = idOf('Нить знаний');
    const written = (await finish(clock, api.writeCard(thread), 1_500)).view.card;
    const originals = (written?.links ?? []).map((link) => link.name);
    expect(originals.length).toBeGreaterThan(0);
    clock.advance(CHECK_AFTER_MS);
    expect(value(await api.knowledge(thread)).card?.links).toEqual([]);
    const more = (await finish(clock, api.writeMore(thread), 1_500)).view.card;
    expect(more?.links.length).toBeGreaterThan(0);
    for (const link of more?.links ?? []) expect(originals).not.toContain(link.name);
  });

  it('checks only the continuation and its links after «Ещё» on a checked card', async () => {
    const { api, clock } = setup();
    const leaf = idOf('Лист');
    const first = (await finish(clock, api.writeCard(leaf), 1_500)).view.card;
    expect(first?.links).toHaveLength(4);
    clock.advance(CHECK_AFTER_MS);
    const checked = value(await api.knowledge(leaf)).card;
    expect(checked).toMatchObject({ check: 'done' });
    expect(checked?.links).toHaveLength(3);
    expect(checked?.corrections).toHaveLength(2);
    const more = (await finish(clock, api.writeMore(leaf), 1_500)).view.card;
    expect(more?.links).toHaveLength(5);
    expect(more?.check).toBe('pending');
    clock.advance(CHECK_AFTER_MS);
    const rechecked = value(await api.knowledge(leaf)).card;
    expect(rechecked).toMatchObject({ check: 'done' });
    expect(rechecked?.links.slice(0, 3)).toEqual(checked?.links);
    expect(rechecked?.links).toHaveLength(4);
    expect(rechecked?.corrections).toEqual(['Одна связь не подтвердилась и снята.']);
    expect(rechecked?.description.startsWith(checked?.description ?? '?')).toBe(true);
    expect(rechecked?.description.split('Дата здесь уточнена.')).toHaveLength(2);
  });

  it('counts the saved writings of cards and of «Ещё» together in the median', async () => {
    const { api, clock } = setup();
    expect(value(await api.knowledge(1)).cardWritingP50Seconds).toBe(8);
    for (const star of WITH_BASE_CARD) await finish(clock, api.writeMore(star), 1_500);
    expect(value(await api.knowledge(1)).cardWritingP50Seconds).toBe(1.5);
  });
});
