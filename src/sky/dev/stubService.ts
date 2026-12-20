// The stand-in for the service of spec B001 (task T06): the nine addresses over the made-up universe,
// with the trail and visits kept in memory. A dry run behaves as on the real service (B001 plan, «Пробный
// прогон»): the database transaction is rolled back, so no visit and no question is kept, but the trail
// lives in the session and moves.

import {
  cleanQuestion,
  DEFAULT_SIZE,
  MAX_SIZE,
  QuestionBook,
  submissionText,
  type Row,
} from './stubQuestions.ts';
import { WORLD } from './linkStars.ts';
import { QUESTIONS, WITH_CARD, type StubKnowledge } from './universe.ts';
import { REAL_CLOCK, type Clock } from './stubCards.ts';
import { StubLinks } from './stubLinks.ts';
import { baseDescription, baseLinks, baseView, knowledgeOf } from './stubBase.ts';

export interface StubReply {
  readonly status: number;
  readonly body: unknown;
}

/** ProblemDetails with the code in `type`, as B001 plan, «Ошибки». */
const problem = (status: number, code: string, detail: string): StubReply => ({
  status,
  body: { type: code, title: code, status, detail },
});

/** The number of a send came with another question (B001 1.3). */
const mismatch = (): StubReply =>
  problem(422, 'submission-mismatch', 'Этот номер отправки уже занят другим вопросом.');
const aiFailed = (): StubReply => problem(502, 'ai-bad-answer', 'ИИ ответил не по форме; попробуйте ещё раз');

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

/** What an own question sends, to tell one send from another: its canonical text, never cut. */
const ownSent = (text: string): string => `own:${submissionText(text)}`;
/** What a next question sends: the question and the number of the suggestion. */
const nextSent = (id: number, n: number): string => `next:${String(id)}:${String(n)}`;

/** A send of a question the service has written: the question and what was sent, to spot another send. */
interface Written {
  readonly id: number;
  readonly signature: string;
}

export class StubService {
  private readonly visited = new Set<number>();
  private readonly book: QuestionBook;
  /** Questions written, by the number of the send (the `Idempotency-Key`), as B001 1.3 keeps them. */
  private readonly submissions = new Map<string, Written>();
  /** Numbers of the sends being answered now, with the request each is for: the AI is working on them. */
  private readonly writing = new Map<string, string>();
  private standingAt: number | null = null;
  private readonly history: number[] = [];
  private readonly cards: StubLinks;

  /** `empty`: the author's sky has no stars and no questions (the first entry). `clock`: tests hand in theirs. */
  constructor(empty = false, clock: Clock = REAL_CLOCK) {
    this.book = new QuestionBook(empty);
    this.cards = new StubLinks(clock);
    if (!empty)
      for (const question of QUESTIONS) for (const id of question.route.slice(0, 2)) this.visited.add(id);
  }

  /** As `dispatch`, but also the two writing addresses, which take time (the card is written with a delay). */
  dispatchAsync(
    method: string,
    url: URL,
    body: Readonly<Record<string, unknown>>,
    submission: string | null = null,
  ): Promise<StubReply> {
    const key = routeKey(method, url.pathname);
    const more = key === 'POST /knowledge/#/card/more';
    if (key === 'POST /knowledge/#/links') return this.cards.propose(url);
    if (!more && key !== 'POST /knowledge/#/card') {
      return Promise.resolve(this.dispatch(method, url, body, submission));
    }
    const star = WORLD.find((entry) => entry.id === numberAt(url.pathname.split('/'), 3));
    return this.cards.write({
      star,
      baseCard:
        star !== undefined && WITH_CARD.has(star.id)
          ? { description: baseDescription(star), links: baseLinks(star), mentions: [] }
          : null,
      base: star === undefined ? {} : baseView(star),
      more,
      dry: url.searchParams.get('dry') === 'true',
    });
  }

  /**
   * The AI starts on the send `submission` (`null`: it has no number) for `request` (its address and body),
   * as B001 1.3 (criterion 15a): a number already written goes on and gets the written question back; while
   * the number is being answered, the same request gets 409 `question-in-progress` and another one 422.
   * Else `null`, and the number is held for `request`.
   */
  startWriting(submission: string | null, request: string): StubReply | null {
    if (submission === null || this.submissions.has(submission)) return null;
    const held = this.writing.get(submission);
    if (held === undefined) {
      this.writing.set(submission, request);
      return null;
    }
    return held === request ? this.inProgress() : mismatch();
  }

  /**
   * What a request sends, as a written send is compared (B001 1.3.1): the canonical text of an own question,
   * the question and the number of a next one. Two sends differing only by spaces are the same request.
   */
  sentAs(method: string, url: URL, body: Readonly<Record<string, unknown>>): string {
    const parts = url.pathname.split('/').filter((part) => part !== '');
    switch (routeKey(method, url.pathname)) {
      case 'POST /questions':
        return ownSent(typeof body['question'] === 'string' ? body['question'] : '');
      case 'POST /questions/#/next/#':
        return nextSent(numberAt(parts, 2), numberAt(parts, 4));
      default:
        return `${method} ${url.pathname}`;
    }
  }

  /** The AI is done with the send `submission` it held for `request`. */
  stopWriting(submission: string | null, request: string): void {
    if (submission !== null && this.writing.get(submission) === request) this.writing.delete(submission);
  }

  /**
   * Answer one request: `url` is the path with the query, `body` the parsed JSON body, `submission` the
   * `Idempotency-Key` header of a question (`null` when it has none).
   */
  dispatch(
    method: string,
    url: URL,
    body: Readonly<Record<string, unknown>>,
    submission: string | null = null,
  ): StubReply {
    const dry = url.searchParams.get('dry') === 'true';
    const parts = url.pathname.split('/').filter((part) => part !== '');
    const key = routeKey(method, url.pathname);
    if (method === 'GET' && parts[1] === 'questions' && parts[2] === 'by-submission') {
      return this.bySubmission(parts[3] ?? '');
    }
    switch (key) {
      case 'GET /sky':
        return this.sky();
      case 'GET /knowledge/#':
        return this.knowledge(numberAt(parts, 2));
      case 'GET /questions':
        return this.questionList(url.searchParams.get('page'), url.searchParams.get('size'));
      case 'GET /questions/#':
        return this.question(numberAt(parts, 2));
      case 'POST /questions':
        return this.ask(typeof body['question'] === 'string' ? body['question'] : '', dry, submission);
      case 'POST /questions/#/next/#':
        return this.askNext(numberAt(parts, 2), numberAt(parts, 4), dry, submission);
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
    const asked = this.book.asked();
    for (const question of asked) for (const id of question.route) ids.add(id);
    return found({
      constellations: asked.map((q) => ({ questionId: q.id, question: q.question, steps: q.route })),
      stars: [...ids].map((id) => this.star(knowledgeOf(id))),
      standingAt: this.standingAt,
    });
  }

  knowledge(id: number): StubReply {
    const knowledge = WORLD.find((entry) => entry.id === id);
    return knowledge === undefined || !this.cards.exists(id)
      ? problem(404, 'not-found', 'такого знания нет')
      : found(this.view(knowledge));
  }

  /** A bare array, newest first by the time asked, one page — as B001 `ListQuestions`. */
  questionList(page: string | null, size: string | null): StubReply {
    const wrong = problem(400, 'invalid-input', 'Страница — от 1, размер страницы — от 1 до 200.');
    const asNumber = (text: string | null, otherwise: number): number =>
      text === null ? otherwise : /^-?\d+$/.test(text) ? Number(text) : NaN;
    const at = asNumber(page, 1);
    const count = asNumber(size, DEFAULT_SIZE);
    if (!(at >= 1) || !(count >= 1 && count <= MAX_SIZE)) return wrong;
    return found(
      this.book.page(at, count).map((q) => ({
        id: q.id,
        question: q.question,
        askedAt: new Date(q.askedAt ?? 0).toISOString(),
      })),
    );
  }

  question(id: number): StubReply {
    const question = this.book.get(id);
    return question === undefined
      ? problem(404, 'not-found', 'такого вопроса нет')
      : found(this.answer(question, this.book.suggestionsOf(id)));
  }

  /**
   * A new question. Its route is drawn from the universe; «ошибка» in the text makes the AI fail. The same
   * number of a send gives the written question back, without the AI (B001 1.3).
   */
  ask(text: string, dry: boolean, submission: string | null = null): StubReply {
    const body = cleanQuestion(text);
    return this.submitted(submission, ownSent(text), dry, () => {
      if (body.includes('ошибка') || this.aiFailsFor(submission)) return aiFailed();
      return this.book.write(body, null, null, dry);
    });
  }

  /**
   * Suggested question `n` of question `id`. Asked for the first time, the answer goes into the suggestion's
   * own row (its old number); asked again, into a new row (B001, clarification 6).
   */
  askNext(id: number, n: number, dry: boolean, submission: string | null = null): StubReply {
    if (n < 1 || n > 3) return problem(400, 'invalid-input', 'Следующих вопросов три: номер от 1 до 3.');
    const suggested = this.book.get(id) === undefined ? undefined : this.book.suggestion(id, n);
    if (suggested === undefined) return problem(404, 'not-found', 'такого вопроса нет');
    return this.submitted(submission, nextSent(id, n), dry, () => {
      if (suggested.question.includes('ошибка') || this.aiFailsFor(submission)) return aiFailed();
      const into = suggested.askedAt === null ? suggested : null;
      return this.book.write(suggested.question, id, into, dry);
    });
  }

  /**
   * Sends whose AI is to fail (`?delay=error` on the page): the failure comes where the AI would answer,
   * after the checks of a number already written, so a replay still gets its question and a reuse 422.
   */
  readonly failingAi = new Set<string>();

  private aiFailsFor(submission: string | null): boolean {
    return submission !== null && this.failingAi.has(submission);
  }

  /** The question written under a number of a send; 409 while it is being written, 404 when nothing is. */
  bySubmission(submission: string): StubReply {
    const written = this.submissions.get(submission);
    if (written !== undefined) return this.question(written.id);
    if (this.writing.has(submission)) return this.inProgress();
    return problem(404, 'not-found', 'вопроса с таким номером отправки нет');
  }

  /**
   * A send of a question: a number already written gives that question back (422 when the number is of
   * another send); else `make` asks the AI, and a written question is kept under the number.
   */
  private submitted(
    submission: string | null,
    signature: string,
    dry: boolean,
    make: () => [Row, string[]] | StubReply,
  ): StubReply {
    const written = submission === null ? undefined : this.submissions.get(submission);
    if (written !== undefined) {
      return written.signature === signature ? this.question(written.id) : mismatch();
    }
    const made = make();
    if ('status' in made) return made;
    if (submission !== null && !dry) this.submissions.set(submission, { id: made[0].id, signature });
    return found(this.answer(...made));
  }

  private inProgress(): StubReply {
    return problem(409, 'question-in-progress', 'Этот вопрос уже отвечается; спросите чуть позже.');
  }

  trail(): StubReply {
    return found(this.trailBody());
  }

  fly(to: number, dry: boolean): StubReply {
    const knowledge = WORLD.find((entry) => entry.id === to);
    if (knowledge === undefined || !this.cards.exists(to)) return problem(404, 'not-found', 'нет такого');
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
      knowledge: this.view(knowledgeOf(previous)),
      firstVisit: false,
    });
  }

  private trailBody(): unknown {
    return { standingAt: this.standingAt, cameFrom: this.history.at(-1) ?? null };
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

  /** The knowledge as a read gives it, with what the stub wrote into its card. */
  private view(knowledge: StubKnowledge): unknown {
    return this.cards.read(baseView(knowledge), knowledge.id);
  }

  private answer(question: Row, next: readonly string[]): unknown {
    return {
      id: question.id,
      question: question.question,
      answer: question.answer,
      verification: 'ai_created',
      route: question.route.map((id) => ({
        knowledgeId: id,
        name: knowledgeOf(id).name,
        why: 'шаг выдуманного маршрута',
      })),
      next,
      askedAt: new Date(question.askedAt ?? 0).toISOString(),
    };
  }
}
