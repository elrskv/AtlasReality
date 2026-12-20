// The links of the AI in the stand-in service (spec F002 1.2, task T23): how B004 answers
// `POST /api/knowledge/{id}/links`, kept in memory (reset when the server restarts). It extends the cards
// (`StubCards`) because the lock is one: the writing of a card and the proposing of links hold the same
// star, and a second press is 409 `card-in-progress` or `links-in-progress` in both directions. While links
// are proposed a read says `linksWriting` (a trial writing too, unlike `cardWriting`). The five 200 answers:
// proposed now; proposed now in a trial (a new knowledge has `to: null`, nothing stays); proposed before;
// ways by the rule; a card. A card written afterwards replaces the proposed links: a read shows the card's.
//
// Scenarios, by star outside the registry of the made-up universe (no article, no card, no ways; they sit
// on the route of the question «Как растения едят свет?» — the last four stars of its constellation, or
// open the star by its number, 101–104). Every other such star: a fast proposal of three registry stars
// other than itself. The knowledge the AI «creates» (111–115) is 404 until a real proposal stores it;
// a trial leaves it 404.
//
//   Эхо дальней звезды  slow proposal, 20 s, four targets of different origin: «Свет» and «Оптика» are
//                       confirmed (registry), «Нить знаний» was made by the AI earlier, «Лунный хор» is
//                       new (no number in a trial)                                   (links-slow)
//   Тихий шторм         the first press is 502 ai-bad-answer, the second proposes three links (links-retry)
//   Пустой берег        a proposal only to new knowledge: in a trial every `to` is null, so the answer
//                       has no ways — the message «связи только к новым знаниям»      (links-new-only)
//   Медленная гавань    a slow card (20 s, dev/stubCards.ts) and slow links (20 s): press one, then
//                       the other, for the answer «занято другой операцией»          (links-and-card-slow)

import { baseView } from './stubBase.ts';
import { isConfirmed, wayTo, type StubWay } from './stubCardBody.ts';
import { REAL_CLOCK, StubCards, type Clock, type WriteRequest } from './stubCards.ts';
import { WORLD } from './linkStars.ts';
import type { StubReply } from './stubService.ts';
import { KNOWLEDGE, type StubKnowledge } from './universe.ts';

/** The names of the scenario stars, for the tester and the tests. */
export const STARS = {
  slow: 'Эхо дальней звезды',
  badFirst: 'Тихий шторм',
  onlyNew: 'Пустой берег',
  bothSlow: 'Медленная гавань',
} as const;

const FAST_MS = 1_500;
const SLOW_MS = 20_000;
/** Step between the registry stars of a default proposal. */
const STRIDE = 4;
const DEFAULT_TARGETS = 3;

interface Plan {
  readonly ms: number;
  readonly failFirst: boolean;
  /** Names of the targets, in the order of the ways. */
  readonly targets: readonly string[];
  /** Targets the proposal creates: a trial gives them no number. */
  readonly fresh: readonly string[];
}

const PLANS: ReadonlyMap<string, Plan> = new Map([
  [
    STARS.slow,
    {
      ms: SLOW_MS,
      failFirst: false,
      targets: ['Свет', 'Оптика', 'Нить знаний', 'Лунный хор'],
      fresh: ['Лунный хор'],
    },
  ],
  [
    STARS.badFirst,
    {
      ms: FAST_MS,
      failFirst: true,
      targets: ['Закат', 'Спектр', 'Стеклянный ветер'],
      fresh: ['Стеклянный ветер'],
    },
  ],
  [
    STARS.onlyNew,
    {
      ms: FAST_MS,
      failFirst: false,
      targets: ['Тёмная гавань', 'Бумажный маяк'],
      fresh: ['Тёмная гавань', 'Бумажный маяк'],
    },
  ],
  [
    STARS.bothSlow,
    { ms: SLOW_MS, failFirst: false, targets: ['Солнце', 'Север времени'], fresh: ['Север времени'] },
  ],
]);

/** Knowledge the AI creates while proposing: it does not exist until a real proposal stores it. */
const FRESH_IDS: ReadonlySet<number> = new Set(
  [...PLANS.values()].flatMap((plan) =>
    plan.fresh.flatMap((name) => KNOWLEDGE.filter((entry) => entry.name === name).map((entry) => entry.id)),
  ),
);

/** Registry stars other than `star` itself, `STRIDE` apart, `DEFAULT_TARGETS` of them. */
const otherStars = (star: StubKnowledge): StubKnowledge[] => {
  const pool = KNOWLEDGE.filter((entry) => entry.kind !== null && entry.id !== star.id);
  return Array.from(
    { length: Math.min(DEFAULT_TARGETS, pool.length) },
    (_, i) => pool[(star.id + i * STRIDE) % pool.length],
  ).flatMap((entry) => (entry === undefined ? [] : [entry]));
};

const planOf = (star: StubKnowledge): Plan =>
  PLANS.get(star.name) ?? {
    ms: FAST_MS,
    failFirst: false,
    fresh: [],
    targets: otherStars(star).map((entry) => entry.name),
  };

const problem = (status: number, code: string, detail: string): StubReply => ({
  status,
  body: { type: code, title: code, status, detail },
});

const found = (body: unknown): StubReply => ({ status: 200, body });

const busy = (holder: 'card' | 'links'): StubReply =>
  holder === 'card'
    ? problem(409, 'card-in-progress', 'Карточка этого знания ещё пишется.')
    : problem(409, 'links-in-progress', 'Связи этого знания уже предлагаются.');

type Record_ = Record<string, unknown>;

const recordsOf = (value: unknown): Record_[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is Record_ => typeof entry === 'object' && entry !== null)
    : [];

/** A way as the wire has it: `confirmed` always there, from the target when the stub did not say. */
const marked = (way: Record_): Record_ => {
  const { to, kind, confirmed } = way;
  if (typeof confirmed === 'boolean') return way;
  return {
    ...way,
    confirmed: isConfirmed(typeof to === 'number' ? to : null, typeof kind === 'string' ? kind : null),
  };
};

/** A knowledge with `confirmed` on every way and every link of its card. */
const withMarks = (view: Record_): Record_ => {
  const card = view['card'];
  return {
    ...view,
    ways: recordsOf(view['ways']).map(marked),
    card:
      typeof card === 'object' && card !== null
        ? { ...card, links: recordsOf(Reflect.get(card, 'links')).map(marked) }
        : card,
  };
};

export class StubLinks extends StubCards {
  /** Who holds a star: one lock for the card and the links. */
  private readonly holders = new Map<number, 'card' | 'links'>();
  /** The links proposed (not in a trial), which a read of a star without a card shows as its ways. */
  private readonly proposed = new Map<number, StubWay[]>();
  private readonly asked = new Map<number, number>();
  /** The new knowledge a real proposal stored. */
  private readonly created = new Set<number>();

  /** Whether the knowledge exists: the ones the AI creates only after a real proposal stored them. */
  exists(id: number): boolean {
    return !FRESH_IDS.has(id) || this.created.has(id);
  }

  constructor(private readonly time: Clock = REAL_CLOCK) {
    super(time);
  }

  /** The read of the cards plus `linksWriting`, `confirmed`, and the proposed links where there is no card. */
  override read(base: Readonly<Record_>, id: number): Record_ {
    const view = super.read(base, id);
    const proposed = this.proposed.get(id);
    const shown = proposed !== undefined && view['card'] === null ? { ...view, ways: proposed } : view;
    return { ...withMarks(shown), linksWriting: this.holders.get(id) === 'links' };
  }

  /** The card's writing takes the lock; a star held by links is 409 `links-in-progress`. */
  override async write(request: WriteRequest): Promise<StubReply> {
    const id = request.star?.id;
    if (id !== undefined && !this.exists(id)) return problem(404, 'not-found', 'такого знания нет');
    const holder = id === undefined ? undefined : this.holders.get(id);
    if (id === undefined || holder === 'card') return super.write(request);
    if (holder === 'links') return busy('links');
    this.holders.set(id, 'card');
    try {
      const reply = await super.write(request);
      const { body } = reply;
      const isView = reply.status === 200 && typeof body === 'object' && body !== null;
      return isView
        ? found({ ...withMarks(Object.fromEntries(Object.entries(body))), linksWriting: false })
        : reply;
    } finally {
      this.holders.delete(id);
    }
  }

  /** `POST /api/knowledge/{id}/links[?dry=true]`. */
  async propose(url: URL): Promise<StubReply> {
    const id = Number(url.pathname.split('/')[3]);
    const star = WORLD.find((entry) => entry.id === id);
    if (star === undefined || !this.exists(id)) return problem(404, 'not-found', 'такого знания нет');
    const holder = this.holders.get(id);
    if (holder !== undefined) return busy(holder);
    const dry = url.searchParams.get('dry') === 'true';
    const view = this.read(baseView(star), id);
    // A card, proposed links or ways by the rule: the answer is what is there, the AI is not called.
    if (view['card'] !== null || recordsOf(view['ways']).length > 0) return found({ ...view, dry: false });
    const plan = planOf(star);
    const attempt = this.asked.get(id) ?? 0;
    this.asked.set(id, attempt + 1);
    this.holders.set(id, 'links');
    try {
      await this.time.sleep(plan.ms);
    } finally {
      this.holders.delete(id);
    }
    if (plan.failFirst && attempt === 0) {
      return problem(502, 'ai-bad-answer', 'ИИ ответил не по форме; попробуйте ещё раз');
    }
    const ways = plan.targets.flatMap((name, index) => {
      const target = KNOWLEDGE.find((entry) => entry.name === name);
      if (target === undefined) return [];
      return [wayTo(index, dry && plan.fresh.includes(name) ? null : target.id, name, target.kind)];
    });
    if (dry) return found({ ...this.read(baseView(star), id), ways, dry: true });
    this.proposed.set(id, ways);
    for (const way of ways) if (way.to !== null) this.created.add(way.to);
    return found({ ...this.read(baseView(star), id), dry: false });
  }
}
