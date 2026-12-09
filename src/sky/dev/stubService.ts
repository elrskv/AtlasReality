// The stand-in for the service of spec B001 (task T06): the nine addresses over the made-up universe,
// with the trail and visits kept in memory. A dry run behaves as on the real service (B001 plan, «Пробный
// прогон»): the database transaction is rolled back, so no visit and no question is kept, but the trail
// lives in the session and moves.

import { KNOWLEDGE, LINKS, QUESTIONS, WITH_CARD, type StubKnowledge, type StubQuestion } from './universe.ts';

export interface StubReply {
  readonly status: number;
  readonly body: unknown;
}

/** How many ways a star shows before the rest lie in the fog. */
const FIRST_WAYS = 3;
/** Ways beyond the known links that the fog pretends to hold, so the counter has something to count. */
const EXTRA_FOG = 7;
/** How many knowledge a made-up route takes. */
const ROUTE_LENGTH = 5;
/** Step between the starts of successive made-up routes, so new questions land on different stars. */
const ROUTE_SPREAD = 7;

/** ProblemDetails with the code in `type`, as B001 plan, «Ошибки». */
const problem = (status: number, code: string, detail: string): StubReply => ({
  status,
  body: { type: code, title: code, status, detail },
});

const found = (body: unknown): StubReply => ({ status: 200, body });

const numberAt = (parts: readonly string[], index: number): number => Number(parts[index] ?? 'NaN');

/** `GET /knowledge/#`-style key of an `/api/...` request: numbers in the path become `#`. */
export const routeKey = (method: string, pathname: string): string => {
  const [root, ...rest] = pathname.split('/').filter((part) => part !== '');
  if (root !== 'api') return `${method} ${pathname}`;
  return `${method} /${rest.map((p) => (/^\d+$/.test(p) ? '#' : p)).join('/')}`;
};

interface StarBody {
  readonly id: number;
  readonly name: string;
  readonly kind: string | null;
  readonly largeArea: string | null;
  readonly generality: number;
  readonly visited: boolean;
}

export class StubService {
  private readonly visited = new Set<number>();
  private readonly questions: StubQuestion[] = [...QUESTIONS];
  private standingAt: number | null = null;
  private readonly history: number[] = [];

  constructor() {
    for (const question of QUESTIONS) for (const id of question.route.slice(0, 2)) this.visited.add(id);
  }

  /** Answer one request: `url` is the path with the query, `body` the parsed JSON body. */
  dispatch(method: string, url: URL, body: Readonly<Record<string, unknown>>): StubReply {
    const dry = url.searchParams.get('dry') === 'true';
    const parts = url.pathname.split('/').filter((part) => part !== '');
    const key = routeKey(method, url.pathname);
    switch (key) {
      case 'GET /sky':
        return this.sky();
      case 'GET /knowledge/#':
        return this.knowledge(numberAt(parts, 2));
      case 'GET /questions':
        return this.questionList(
          Number(url.searchParams.get('page') ?? '1'),
          Number(url.searchParams.get('size') ?? '20'),
        );
      case 'GET /questions/#':
        return this.question(numberAt(parts, 2));
      case 'POST /questions':
        return this.ask(typeof body['question'] === 'string' ? body['question'] : '', dry);
      case 'POST /questions/#/next/#':
        return this.askNext(numberAt(parts, 2), numberAt(parts, 4), dry);
      case 'GET /trail':
        return this.trail();
      case 'POST /trail/flights':
        return this.fly(typeof body['to'] === 'number' ? body['to'] : NaN, dry);
      case 'POST /trail/back':
        return this.back();
      default:
        return problem(404, 'not-found', `нет такого адреса: ${key}`);
    }
  }

  sky(): StubReply {
    const ids = new Set<number>(this.visited);
    for (const question of this.questions) for (const id of question.route) ids.add(id);
    return found({
      constellations: this.questions.map((q) => ({ questionId: q.id, question: q.question, steps: q.route })),
      stars: [...ids].map((id) => this.star(this.knowledgeOf(id))),
      standingAt: this.standingAt,
    });
  }

  knowledge(id: number): StubReply {
    const knowledge = KNOWLEDGE.find((entry) => entry.id === id);
    return knowledge === undefined
      ? problem(404, 'not-found', 'такого знания нет')
      : found(this.view(knowledge));
  }

  /** A bare array, newest first by the time asked, one page — as B001 `ListQuestions`. */
  questionList(page: number, size: number): StubReply {
    const items = [...this.questions]
      .sort((a, b) => b.askedAt.localeCompare(a.askedAt) || b.id - a.id)
      .slice((page - 1) * size, page * size)
      .map((q) => ({ id: q.id, question: q.question, askedAt: q.askedAt }));
    return found(items);
  }

  question(id: number): StubReply {
    const question = this.questions.find((q) => q.id === id);
    return question === undefined
      ? problem(404, 'not-found', 'такого вопроса нет')
      : found(this.answer(question));
  }

  /** A new question. Its route is drawn from the universe; «ошибка» in the text makes the AI fail. */
  ask(text: string, dry: boolean): StubReply {
    if (text.includes('ошибка')) {
      return problem(502, 'ai-bad-answer', 'ИИ ответил не по форме; попробуйте ещё раз');
    }
    const id = this.questions.reduce((top, q) => Math.max(top, q.id), 0) + 1;
    const start = (id * ROUTE_SPREAD) % (KNOWLEDGE.length - ROUTE_LENGTH);
    const question: StubQuestion = {
      id,
      question: text,
      answer: `Выдуманный ответ на «${text}» для разработки неба.`,
      route: KNOWLEDGE.slice(start, start + ROUTE_LENGTH).map((entry) => entry.id),
      next: [`${text} — глубже?`, `${text} — шире?`, `${text} — в истории?`],
      askedAt: new Date().toISOString(),
    };
    if (!dry) this.questions.push(question);
    return found(this.answer(question));
  }

  askNext(id: number, n: number, dry: boolean): StubReply {
    const question = this.questions.find((q) => q.id === id);
    const next = question?.next[n - 1];
    return next === undefined ? problem(404, 'not-found', 'такого вопроса нет') : this.ask(next, dry);
  }

  trail(): StubReply {
    return found(this.trailBody());
  }

  fly(to: number, dry: boolean): StubReply {
    const knowledge = KNOWLEDGE.find((entry) => entry.id === to);
    if (knowledge === undefined) return problem(404, 'not-found', 'такого знания нет');
    const firstVisit = !this.visited.has(to);
    if (this.standingAt !== null) this.history.push(this.standingAt);
    this.standingAt = to;
    if (!dry) this.visited.add(to);
    return found({ trail: this.trailBody(), knowledge: this.view(knowledge), firstVisit });
  }

  back(): StubReply {
    const previous = this.history.pop();
    if (previous === undefined) return problem(409, 'nothing-behind', 'назад некуда');
    this.standingAt = previous;
    return found({
      trail: this.trailBody(),
      knowledge: this.view(this.knowledgeOf(previous)),
      firstVisit: false,
    });
  }

  private trailBody(): unknown {
    return { standingAt: this.standingAt, cameFrom: this.history.at(-1) ?? null };
  }

  private knowledgeOf(id: number): StubKnowledge {
    const knowledge = KNOWLEDGE.find((entry) => entry.id === id);
    if (knowledge === undefined) throw new Error(`The universe has no knowledge ${String(id)}`);
    return knowledge;
  }

  private star(knowledge: StubKnowledge): StarBody {
    return {
      id: knowledge.id,
      name: knowledge.name,
      kind: knowledge.kind,
      largeArea: knowledge.largeAreas[0] ?? null,
      generality: knowledge.generality,
      visited: this.visited.has(knowledge.id),
    };
  }

  private view(knowledge: StubKnowledge): unknown {
    const links = LINKS.filter((l) => l.from === knowledge.id || l.to === knowledge.id).map((l) => {
      const other = this.knowledgeOf(l.from === knowledge.id ? l.to : l.from);
      return { to: other.id, name: other.name, kind: other.kind, family: l.family, label: l.label };
    });
    const hasCard = WITH_CARD.has(knowledge.id);
    const ways = links
      .slice(0, FIRST_WAYS)
      .map((way) => (hasCard ? way : { ...way, family: null, label: null }));
    const areaNodes = KNOWLEDGE.filter(
      (e) => e.kind === 'concept' && e.largeAreas[0] === knowledge.largeAreas[0],
    )
      .filter((e) => e.id !== knowledge.id)
      .slice(0, 2)
      .map((e) => ({ id: e.id, name: e.name }));
    return {
      id: knowledge.id,
      name: knowledge.name,
      origin: knowledge.kind === null ? 'ai' : 'wikipedia',
      kind: knowledge.kind,
      generality: knowledge.generality,
      largeAreas: knowledge.largeAreas,
      areaNodes,
      articleStart: knowledge.articleStart,
      ways,
      fogCount: Math.max(0, links.length - ways.length) + (knowledge.kind === null ? 0 : EXTRA_FOG),
      card: hasCard
        ? {
            description: `${knowledge.name}: выдуманное описание для разработки неба.`,
            verification: 'ai_created',
            links,
          }
        : null,
    };
  }

  private answer(question: StubQuestion): unknown {
    return {
      id: question.id,
      question: question.question,
      answer: question.answer,
      verification: 'ai_created',
      route: question.route.map((id) => ({
        knowledgeId: id,
        name: this.knowledgeOf(id).name,
        why: 'шаг выдуманного маршрута',
      })),
      next: question.next,
      askedAt: question.askedAt,
    };
  }
}
