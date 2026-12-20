// The cards of the stand-in service (spec F002, task T09): how B003 answers `POST /api/knowledge/{id}/card`
// and `…/card/more`, kept in memory (reset when the server restarts). The card is written with a delay; while
// it is written `GET` shows `cardWriting`; a second `POST` meanwhile is 409; a repeat returns the written
// card at once; `dry=true` keeps nothing. After CHECK_AFTER_MS the second pass changes `check`.
//
// Scenarios, by star of the made-up universe (one per replay file of B003; every other star: a normal
// fast card, check `done` with no changes):
//
//   Оптика          slow card, 20 s                       (card-slow)
//   Длина волны     long card, 60 s                       (card-wait)
//   Закат           the first POST is 502 ai-bad-answer, the second gives the card   (card-retry)
//   Хлорофилл       an invented link: the second link leads to «Нить знаний»; in a trial, to nothing   (card-invented)
//   Лист            the check corrects the text, drops a link, gives `corrections`   (card-checked)
//   Хлоропласт      the check fails: `check: failed`      (verify-broken)
//   Нить знаний     the check drops every link: `ways` empty   (verify-drop-all)
//   Призма          the check is deferred: `check: deferred`   (daily cap)
//   Радуга          «Ещё» is slow, 20 s                   (card-more-slow)
//   Солнце          «Ещё» is malformed after 20 s: 502 ai-bad-answer, `extended` stays false   (card-more-broken)

import {
  buildCard,
  continuationLinks,
  MAX_LINKS,
  moreParagraph,
  TAIL,
  type StubCardBody,
  type StubWay,
} from './stubCardBody.ts';
import type { StubReply } from './stubService.ts';
import type { components } from '../src/api/types.gen.ts';
import { KNOWLEDGE, type StubKnowledge } from './universe.ts';

type WireCardCheck = components['schemas']['CardCheck'];

/** Time as the stub sees it; tests hand in their own. */
export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const REAL_CLOCK: Clock = {
  now: () => Date.now(),
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/** A fast card's writing, ms. */
const FAST_MS = 1_500;
/** When the second pass is done after a write, ms. */
export const CHECK_AFTER_MS = 12_000;
/** The median `cardWritingP50Seconds` shows until the stub has written this many cards itself. */
export const MIN_WRITES_FOR_P50 = 5;
const DEFAULT_P50_SECONDS = 8;
/** How many links the card shows as ways of the star: all it can hold. */
const MAX_WAYS = MAX_LINKS;
/** How many of the stub's own writing times the median is taken over. */
const KEPT_SECONDS = 50;

type Outcome = 'done' | 'corrections' | 'failed' | 'drops-all' | 'deferred';

interface Plan {
  readonly writeMs: number;
  readonly moreMs: number;
  readonly failFirst: boolean;
  readonly moreBroken: boolean;
  readonly invented: boolean;
  readonly outcome: Outcome;
}

const NORMAL: Plan = {
  writeMs: FAST_MS,
  moreMs: FAST_MS,
  failFirst: false,
  moreBroken: false,
  invented: false,
  outcome: 'done',
};

const named = (name: string): number => {
  const star = KNOWLEDGE.find((entry) => entry.name === name);
  if (star === undefined) throw new Error(`The universe has no star «${name}»`);
  return star.id;
};

const SCENARIOS: ReadonlyMap<number, Plan> = new Map([
  [named('Оптика'), { ...NORMAL, writeMs: 20_000 }],
  [named('Длина волны'), { ...NORMAL, writeMs: 60_000 }],
  [named('Закат'), { ...NORMAL, failFirst: true }],
  [named('Хлорофилл'), { ...NORMAL, invented: true }],
  [named('Лист'), { ...NORMAL, outcome: 'corrections' }],
  [named('Хлоропласт'), { ...NORMAL, outcome: 'failed' }],
  [named('Нить знаний'), { ...NORMAL, outcome: 'drops-all' }],
  [named('Призма'), { ...NORMAL, outcome: 'deferred' }],
  [named('Медленная гавань'), { ...NORMAL, writeMs: 20_000 }], // with slow links, dev/stubLinks.ts
  [named('Радуга'), { ...NORMAL, moreMs: 20_000 }],
  [named('Солнце'), { ...NORMAL, moreMs: 20_000, moreBroken: true }],
]);

interface Stored {
  body: StubCardBody;
  extended: boolean;
  check: WireCardCheck;
  checkAt: number | null;
  corrections: readonly string[];
  /** Names of the links the check removed: «Ещё» does not bring them back. */
  removed: readonly string[];
  /** What an earlier check already covered (a saved card, then «Ещё»): the next check takes only the rest. */
  covered: { readonly description: number; readonly links: number } | null;
  readonly plan: Plan;
}

/** A request to write: `base` is the knowledge's read without what this stub wrote. */
export interface WriteRequest {
  readonly star: StubKnowledge | undefined;
  /** The card the universe itself gave the star, if it did. */
  readonly baseCard: StubCardBody | null;
  readonly base: Readonly<Record<string, unknown>>;
  readonly more: boolean;
  readonly dry: boolean;
}

const problem = (status: number, code: string, detail: string): StubReply => ({
  status,
  body: { type: code, title: code, status, detail },
});

const found = (body: unknown): StubReply => ({ status: 200, body });

export class StubCards {
  private readonly stored = new Map<number, Stored>();
  private readonly writing = new Set<number>();
  /** The writings a `GET` shows (a trial writing is not shown). */
  private readonly shown = new Set<number>();
  private readonly attempts = new Map<number, number>();
  private readonly seconds: number[] = [];

  constructor(private readonly clock: Clock = REAL_CLOCK) {}

  /** A read of a knowledge with what this stub wrote into it. */
  read(base: Readonly<Record<string, unknown>>, id: number): Record<string, unknown> {
    const card = this.stored.get(id);
    const common = { cardWriting: this.shown.has(id), cardWritingP50Seconds: this.p50() };
    if (card === undefined) return { ...base, ...common };
    this.settle(card);
    return { ...base, ...common, ways: waysOf(card), card: cardOf(card) };
  }

  async write(request: WriteRequest): Promise<StubReply> {
    const { star } = request;
    if (star === undefined) return problem(404, 'not-found', 'такого знания нет');
    if (this.writing.has(star.id)) {
      return problem(409, 'card-in-progress', 'Карточка этого знания ещё пишется.');
    }
    return request.more ? this.writeMore(star, request) : this.writeCard(star, request);
  }

  private async writeCard(star: StubKnowledge, request: WriteRequest): Promise<StubReply> {
    const have = this.stored.get(star.id);
    // A card that is saved (here, or by the universe) is returned as it is: it is not a trial's.
    if (have !== undefined) return found(this.answer(request, have, false));
    if (request.baseCard !== null) return found({ ...request.base, dry: false });
    const plan = SCENARIOS.get(star.id) ?? NORMAL;
    const attempt = this.attempts.get(star.id) ?? 0;
    this.attempts.set(star.id, attempt + 1);
    const started = this.clock.now();
    await this.hold(star.id, plan.writeMs, request.dry);
    if (plan.failFirst && attempt === 0) {
      return problem(502, 'ai-bad-answer', 'ИИ ответил не по форме; попробуйте ещё раз');
    }
    const card = freshCard(star, plan, request.dry);
    if (!request.dry) {
      this.keep(star.id, card);
      this.record(started);
    }
    return found(this.answer(request, card, request.dry));
  }

  private async writeMore(star: StubKnowledge, request: WriteRequest): Promise<StubReply> {
    const have = this.stored.get(star.id);
    const plan = SCENARIOS.get(star.id) ?? NORMAL;
    const card = have ?? (request.baseCard === null ? undefined : cardOfBase(request.baseCard, plan));
    if (card === undefined) return problem(404, 'card-missing', 'У этого знания ещё нет карточки.');
    this.settle(card);
    if (card.extended) return found(this.answer(request, card, false));
    const started = this.clock.now();
    await this.hold(star.id, plan.moreMs, request.dry);
    if (plan.moreBroken) return problem(502, 'ai-bad-answer', 'ИИ не написал продолжение.');
    // The paragraph and one or two new links go after what the card has; its first text and links stay.
    const body: StubCardBody = {
      ...card.body,
      description: card.body.description + moreParagraph(star),
      links: [...card.body.links, ...continuationLinks(star, card.body.links, card.removed)],
    };
    // A card the check has passed is not checked again as a whole: only what «Ещё» added.
    const covered =
      card.check === 'done'
        ? { description: card.body.description.length, links: card.body.links.length }
        : null;
    const extended: Stored = { ...card, body, extended: true, corrections: [], covered };
    if (!request.dry) {
      this.keep(star.id, extended);
      this.record(started);
    }
    return found(this.answer(request, extended, request.dry));
  }

  /** The time of a saved writing, seconds: the last KEPT_SECONDS of the cards and of «Ещё» together. */
  private record(started: number): void {
    this.seconds.push((this.clock.now() - started) / 1000);
    if (this.seconds.length > KEPT_SECONDS) this.seconds.shift();
  }

  /** The writing holds the star for `ms`: a second `POST` is 409, a non-trial `GET` says `cardWriting`. */
  private async hold(id: number, ms: number, dry: boolean): Promise<void> {
    this.writing.add(id);
    if (!dry) this.shown.add(id);
    try {
      await this.clock.sleep(ms);
    } finally {
      this.writing.delete(id);
      this.shown.delete(id);
    }
  }

  /** Stores the card and starts its second pass. */
  private keep(id: number, card: Stored): void {
    const deferred = card.plan.outcome === 'deferred';
    card.check = deferred ? 'deferred' : 'pending';
    card.checkAt = deferred ? null : this.clock.now() + CHECK_AFTER_MS;
    this.stored.set(id, card);
  }

  /** The second pass, when its time has come. */
  private settle(card: Stored): void {
    if (card.check !== 'pending' || card.checkAt === null || this.clock.now() < card.checkAt) return;
    const { body } = card;
    // The check covers the text and the links after `from`: the whole card, or only what «Ещё» added.
    const from = card.covered ?? { description: 0, links: 0 };
    const kept = body.links.slice(0, from.links);
    const added = body.links.slice(from.links);
    switch (card.plan.outcome) {
      case 'failed':
        card.check = 'failed';
        return;
      case 'corrections': {
        const rest = body.description.slice(from.description);
        const fixed = rest.replace(TAIL.raw, TAIL.fixed);
        const dropped = added.slice(-1);
        card.body = {
          ...body,
          description: body.description.slice(0, from.description) + fixed,
          links: [...kept, ...added.slice(0, -1)],
        };
        card.removed = [...card.removed, ...dropped.map((way) => way.name)];
        card.corrections = [
          ...(fixed === rest ? [] : ['Неточная дата в конце текста уточнена.']),
          ...(dropped.length === 0 ? [] : ['Одна связь не подтвердилась и снята.']),
        ];
        break;
      }
      case 'drops-all':
        card.body = { ...body, links: kept };
        card.removed = [...card.removed, ...added.map((way) => way.name)];
        card.corrections = added.length === 0 ? [] : ['Ни одна связь не подтвердилась, все сняты.'];
        break;
      case 'done':
      case 'deferred':
        break;
    }
    card.check = 'done';
  }

  /** `dry` is true only for content this call produced and did not save. */
  private answer(request: WriteRequest, card: Stored, dry: boolean): Record<string, unknown> {
    this.settle(card);
    return {
      ...request.base,
      ways: waysOf(card),
      card: cardOf(card),
      cardWriting: false,
      cardWritingP50Seconds: this.p50(),
      dry,
    };
  }

  /** The median of the stub's own writes, seconds, one decimal; a fixed number until there are enough. */
  private p50(): number {
    if (this.seconds.length < MIN_WRITES_FOR_P50) return DEFAULT_P50_SECONDS;
    const sorted = [...this.seconds].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1
        ? (sorted[middle] ?? 0)
        : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
    return Math.round(median * 10) / 10;
  }
}

/** The card as the service writes it; a trial one has no check and links to a star that was made up. */
function freshCard(star: StubKnowledge, plan: Plan, dry: boolean, check: WireCardCheck = 'none'): Stored {
  const invention = dry ? 'trial' : plan.invented ? 'known' : 'none';
  const tail = plan.outcome === 'corrections' ? TAIL.raw : TAIL.plain;
  return {
    body: buildCard(star, invention, tail),
    extended: false,
    check,
    checkAt: null,
    corrections: [],
    removed: [],
    covered: null,
    plan,
  };
}

/** The card the universe gave a star, as a card «Ещё» can go on from; nothing checked it. */
function cardOfBase(body: StubCardBody, plan: Plan): Stored {
  return {
    body,
    extended: false,
    check: 'none',
    checkAt: null,
    corrections: [],
    removed: [],
    covered: null,
    plan,
  };
}

/** The links of the card that lead somewhere: the ways of the star. */
const waysOf = (card: Stored): StubWay[] =>
  card.body.links.filter((way) => way.to !== null).slice(0, MAX_WAYS);

function cardOf(card: Stored): Record<string, unknown> {
  return {
    description: card.body.description,
    verification: card.check === 'done' ? 'ai_verified' : 'ai_created',
    check: card.check,
    extended: card.extended,
    corrections: card.corrections,
    mentions: card.body.mentions,
    links: card.body.links,
  };
}
