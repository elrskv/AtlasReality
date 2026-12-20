import { describe, expect, it, vi } from 'vitest';
import { createAtlasApi } from '../src/api/client';
import { TEST_TEXTS } from '../src/api/testing';
import type { AtlasApi } from '../src/game/core/ports';
import type { Result } from '../src/game/core/result';
import type { Clock } from './stubCards.ts';
import { STARS } from './stubLinks.ts';
import { StubService } from './stubService.ts';
import { KNOWLEDGE, RESERVED, WITH_CARD as UNIVERSE_CARDS } from './universe.ts';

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
    return service
      .dispatchAsync(init?.method ?? 'GET', url, {})
      .then((reply) => new Response(JSON.stringify(reply.body), { status: reply.status }));
  };
}

const setup = (): { api: AtlasApi; trial: AtlasApi; clock: ReturnType<typeof manualClock> } => {
  const clock = manualClock();
  const service = new StubService(false, clock);
  const make = (dryRun: boolean): AtlasApi =>
    createAtlasApi({ dryRun, fetch: stubFetch(service), texts: TEST_TEXTS });
  return { api: make(false), trial: make(true), clock };
};

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`expected success, got ${result.error.kind}: ${result.error.message}`);
  return result.value;
}

const idOf = (name: string): number => {
  const star = KNOWLEDGE.find((entry) => entry.name === name);
  if (star === undefined) throw new Error(`no star ${name}`);
  return star.id;
};

const SLOW = idOf(STARS.slow);
const BAD_FIRST = idOf(STARS.badFirst);
const ONLY_NEW = idOf(STARS.onlyNew);
const BOTH_SLOW = idOf(STARS.bothSlow);
/** A star the universe gives ways by the rule, and one it gives a card. */
const WITH_RULE_WAYS = 2;
const WITH_CARD = [...UNIVERSE_CARDS][2] ?? 5;
const FAST_CARD = 13;

/** Waits until `count` writings sleep. */
const sleeping = (clock: ReturnType<typeof manualClock>, count = 1) =>
  vi.waitFor(() => {
    expect(clock.sleeping()).toBe(count);
  });

describe('POST …/links of the stand-in service: the five 200 cases', () => {
  it('proposes links to a star with none, after a delay, and a read shows them', async () => {
    const { api, clock } = setup();
    const asking = api.proposeLinks(SLOW);
    await sleeping(clock);
    expect(value(await api.knowledge(SLOW))).toMatchObject({
      linksWriting: true,
      cardWriting: false,
      ways: [],
    });
    clock.advance(20_000);
    const answer = value(await asking);
    expect(answer).toMatchObject({ dry: false, untargeted: 0 });
    expect(answer.view.card).toBeNull();
    expect(answer.view.ways.map((way) => way.confirmed)).toEqual([true, true, false, false]);
    expect(answer.view.ways.every((way) => way.claim !== null && way.family !== null)).toBe(true);
    const read = value(await api.knowledge(SLOW));
    expect(read).toMatchObject({ linksWriting: false, card: null, linksAsk: true });
    expect(read.ways.map((way) => way.to)).toEqual(answer.view.ways.map((way) => way.to));
    expect(read.ways.map((way) => way.confirmed)).toEqual([true, true, false, false]);
  });

  it('proposes in a trial: a new knowledge has no number, nothing stays, the sign is up meanwhile', async () => {
    const { trial, api, clock } = setup();
    const asking = trial.proposeLinks(SLOW);
    await sleeping(clock);
    expect(value(await api.knowledge(SLOW)).linksWriting).toBe(true);
    clock.advance(20_000);
    const answer = value(await asking);
    expect(answer.dry).toBe(true);
    expect(answer.untargeted).toBe(1);
    expect(answer.view.ways).toHaveLength(3);
    expect(value(await api.knowledge(SLOW))).toMatchObject({ linksWriting: false, ways: [] });
    // Nothing was kept: a press proposes again.
    const again = api.proposeLinks(SLOW);
    await sleeping(clock);
    clock.advance(20_000);
    expect(value(await again).dry).toBe(false);
  });

  it('gives what was proposed before at once, dry false even for a trial, without the AI', async () => {
    const { api, trial, clock } = setup();
    const first = api.proposeLinks(ONLY_NEW);
    await sleeping(clock);
    clock.advance(1_500);
    const written = value(await first);
    for (const caller of [api, trial]) {
      const again = value(await caller.proposeLinks(ONLY_NEW));
      expect(again.dry).toBe(false);
      expect(again.view.ways.map((way) => way.to)).toEqual(written.view.ways.map((way) => way.to));
    }
    expect(clock.sleeping()).toBe(0);
  });

  it('gives the ways by the rule at once when the star has them and no card', async () => {
    const { api, clock } = setup();
    const answer = value(await api.proposeLinks(WITH_RULE_WAYS));
    expect(answer).toMatchObject({ dry: false });
    expect(answer.view.card).toBeNull();
    expect(answer.view.ways.length).toBeGreaterThan(0);
    expect(clock.sleeping()).toBe(0);
  });

  it('gives the card and its links at once when the star has a card', async () => {
    const { api, clock } = setup();
    const answer = value(await api.proposeLinks(WITH_CARD));
    expect(answer.dry).toBe(false);
    expect(answer.view.card).not.toBeNull();
    expect(answer.view.ways.length).toBeGreaterThan(0);
    expect(clock.sleeping()).toBe(0);
  });
});

describe('POST …/links of the stand-in service: the lock shared with the card', () => {
  it('answers 409 links-in-progress to a second proposal and to a card while links are proposed', async () => {
    const { api, clock } = setup();
    const asking = api.proposeLinks(SLOW);
    await sleeping(clock);
    expect(await api.proposeLinks(SLOW)).toMatchObject({
      ok: false,
      error: { code: 'links-in-progress', status: 409 },
    });
    expect(await api.writeCard(SLOW)).toMatchObject({
      ok: false,
      error: { code: 'links-in-progress', status: 409 },
    });
    expect(await api.writeMore(SLOW)).toMatchObject({ ok: false, error: { code: 'links-in-progress' } });
    clock.advance(20_000);
    expect(value(await asking).view.ways).toHaveLength(4);
  });

  it('answers 409 card-in-progress to links while the card is written', async () => {
    const { api, clock } = setup();
    const writing = api.writeCard(BOTH_SLOW);
    await sleeping(clock);
    expect(await api.proposeLinks(BOTH_SLOW)).toMatchObject({
      ok: false,
      error: { code: 'card-in-progress', status: 409 },
    });
    clock.advance(20_000);
    expect(value(await writing).view.card).not.toBeNull();
  });

  it('lets the lock go after a failed proposal, and the second press proposes', async () => {
    const { api, clock } = setup();
    const first = api.proposeLinks(BAD_FIRST);
    await sleeping(clock);
    clock.advance(1_500);
    expect(await first).toMatchObject({ ok: false, error: { code: 'ai-bad-answer', status: 502 } });
    expect(value(await api.knowledge(BAD_FIRST))).toMatchObject({ linksWriting: false, ways: [] });
    const second = api.proposeLinks(BAD_FIRST);
    await sleeping(clock);
    clock.advance(1_500);
    expect(value(await second).view.ways.length).toBeGreaterThan(0);
  });

  it('lets a card written afterwards replace the proposed links', async () => {
    const { api, clock } = setup();
    const asking = api.proposeLinks(ONLY_NEW);
    await sleeping(clock);
    clock.advance(1_500);
    const proposed = value(await asking).view.ways.map((way) => way.to);
    expect(proposed.length).toBeGreaterThan(0);
    const writing = api.writeCard(ONLY_NEW);
    await sleeping(clock);
    clock.advance(1_500);
    const card = value(await writing).view;
    expect(card.card).not.toBeNull();
    const read = value(await api.knowledge(ONLY_NEW));
    expect(read.card).not.toBeNull();
    expect(read.ways.map((way) => way.to)).toEqual(card.ways.map((way) => way.to));
    for (const to of proposed) expect(read.ways.some((way) => way.to === to)).toBe(false);
  });

  it('reads cardWriting true and linksWriting false during a card writing; the answer says false', async () => {
    const { api, clock } = setup();
    const writing = api.writeCard(FAST_CARD);
    await sleeping(clock);
    expect(value(await api.knowledge(FAST_CARD))).toMatchObject({ cardWriting: true, linksWriting: false });
    clock.advance(1_500);
    expect(value(await writing).view.linksWriting).toBe(false);
  });

  it('answers 409 card-in-progress to links while a trial card is written', async () => {
    const { api, trial, clock } = setup();
    const writing = trial.writeCard(FAST_CARD);
    await sleeping(clock);
    expect(await api.proposeLinks(FAST_CARD)).toMatchObject({
      ok: false,
      error: { code: 'card-in-progress', status: 409 },
    });
    clock.advance(1_500);
    expect(value(await writing).dry).toBe(true);
  });

  it('gives the ways by the rule and the card with dry false also to a trial', async () => {
    const { trial } = setup();
    expect(value(await trial.proposeLinks(WITH_RULE_WAYS)).dry).toBe(false);
    expect(value(await trial.proposeLinks(WITH_CARD)).dry).toBe(false);
  });

  it('has no new knowledge until a real proposal stores it, and a trial does not', async () => {
    const { api, trial, clock } = setup();
    const created = idOf('Лунный хор');
    expect(await api.knowledge(created)).toMatchObject({
      ok: false,
      error: { code: 'not-found', status: 404 },
    });
    const tried = trial.proposeLinks(SLOW);
    await sleeping(clock);
    clock.advance(20_000);
    value(await tried);
    expect(await api.knowledge(created)).toMatchObject({ ok: false, error: { status: 404 } });
    const written = api.proposeLinks(SLOW);
    await sleeping(clock);
    clock.advance(20_000);
    value(await written);
    expect(value(await api.knowledge(created)).star.name).toBe('Лунный хор');
  });

  it('answers 404 to every writing address on a knowledge not created yet', async () => {
    const { api } = setup();
    const created = idOf('Лунный хор');
    const missing = { ok: false, error: { code: 'not-found', status: 404 } };
    expect(await api.proposeLinks(created)).toMatchObject(missing);
    expect(await api.writeCard(created)).toMatchObject(missing);
    expect(await api.writeMore(created)).toMatchObject(missing);
    expect(await api.fly(created)).toMatchObject({ ok: false, error: { status: 404 } });
  });

  it('keeps the reserved stars out of the routes of generated questions', () => {
    const service = new StubService();
    for (let i = 0; i < 40; i += 1) {
      const reply = service.ask(`вопрос номер ${String(i)}`, false);
      const route: unknown = Reflect.get(Object(reply.body), 'route');
      const ids = Array.isArray(route)
        ? route.map((step: unknown): unknown => Reflect.get(Object(step), 'knowledgeId'))
        : [];
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(RESERVED.has(Number(id))).toBe(false);
    }
  });

  it('never proposes a star to itself by default', async () => {
    const { api, clock } = setup();
    for (const id of [30, 29]) {
      const asking = api.proposeLinks(id);
      await sleeping(clock);
      clock.advance(1_500);
      const ways = value(await asking).view.ways;
      expect(ways.length).toBeGreaterThan(0);
      expect(ways.some((way) => way.to === id)).toBe(false);
    }
  });

  it('says 404 not-found for a star the universe does not have', async () => {
    const { api } = setup();
    expect(await api.proposeLinks(999_999)).toMatchObject({
      ok: false,
      error: { code: 'not-found', status: 404 },
    });
  });
});

describe('the stars of the links scenarios', () => {
  it('proposes only to new knowledge: numbers in the answer, none in a trial', async () => {
    const { api, trial, clock } = setup();
    const tried = trial.proposeLinks(ONLY_NEW);
    await sleeping(clock);
    clock.advance(1_500);
    const dry = value(await tried);
    expect(dry).toMatchObject({ dry: true, untargeted: 2 });
    expect(dry.view.ways).toEqual([]);
    const written = api.proposeLinks(ONLY_NEW);
    await sleeping(clock);
    clock.advance(1_500);
    const answer = value(await written);
    expect(answer.view.ways).toHaveLength(2);
    expect(answer.view.ways.every((way) => !way.confirmed)).toBe(true);
    for (const way of answer.view.ways) expect(value(await api.knowledge(way.to)).origin).toBe('ai');
  });

  it('keeps `confirmed` on the ways of a read of every kind of star', async () => {
    const { api } = setup();
    for (const id of [WITH_CARD, WITH_RULE_WAYS, ONLY_NEW]) {
      const view = value(await api.knowledge(id));
      expect(view.linksAsk).toBe(true);
      for (const way of view.ways) expect(typeof way.confirmed).toBe('boolean');
    }
  });
});
