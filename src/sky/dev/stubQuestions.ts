// The questions of the stand-in service, kept as the real one keeps them (B001, `Question`): an answer
// writes its three suggested next questions as rows without a time asked; the first time a suggestion is
// asked, the answer is written INTO that row (its old number, the time set now); a second time makes a new
// row. The list shows rows with a time asked, newest first. The time is the service's own and rises
// strictly, so that two questions never share it. A question with a trigger of `stubScenes.ts` gets the
// route of that scene.

import { sceneRoute } from './stubScenes.ts';
import { KNOWLEDGE as ALL_KNOWLEDGE, QUESTIONS, RESERVED } from './universe.ts';

/** The stars a generated question may pass through: not the reserved ones. */
const KNOWLEDGE = ALL_KNOWLEDGE.filter((entry) => !RESERVED.has(entry.id));

/** How many knowledge a made-up route takes. */
const ROUTE_LENGTH = 5;
/** Step between the starts of successive made-up routes, so new questions land on different stars. */
const ROUTE_SPREAD = 7;
/** The page the list gives when none is asked for, as B001 `ListQuestions`. */
export const DEFAULT_SIZE = 50;
export const MAX_SIZE = 200;

/** The service cuts a question to this many characters (B001, `HumanText.Clean`). */
const MAX_QUESTION = 1_000;
const BLANK = /[\p{White_Space}\p{Cc}\p{Cf}]/u;

/**
 * The text of a send as the real service fingerprints it (B001 1.3.1, clarification 17,
 * `SubmissionText.Canonical`): a lone surrogate becomes U+FFFD, format characters go, NFC, white space and
 * control characters become one space, the ends are trimmed; the length is never cut. Not the stored text.
 */
export function submissionText(text: string): string {
  return text
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '�')
    .replace(/\p{Cf}/gu, '')
    .normalize('NFC')
    .replace(/[\p{White_Space}\p{Cc}]+/gu, ' ')
    .trim();
}

/**
 * The question as the real service stores it (B001 `HumanText.Clean`): control characters become spaces,
 * spaces collapse, the ends are trimmed, and the text is cut to 1 000 characters without splitting a pair.
 */
export function cleanQuestion(text: string): string {
  let result = '';
  let space = false;
  for (const char of text) {
    if (BLANK.test(char)) {
      space = result.length > 0;
      continue;
    }
    if (space) {
      if (result.length + 1 > MAX_QUESTION) break;
      result += ' ';
      space = false;
    }
    if (result.length + char.length > MAX_QUESTION) break;
    result += char;
  }
  return result;
}

export interface Row {
  readonly id: number;
  /** The text as stored: cleaned when the author typed it, as suggested when it was a suggestion. */
  readonly question: string;
  readonly answer: string;
  readonly route: readonly number[];
  /** Ms since the epoch; `null` for a suggestion not asked yet. */
  readonly askedAt: number | null;
  readonly parentId: number | null;
}

/** Three suggestions after `text`; the second has a double space, as a real suggestion may. */
const suggestionsAfter = (text: string): string[] => [
  `${text} — глубже?`,
  `${text} —  шире?`,
  `${text} — в истории?`,
];

export class QuestionBook {
  private rows: Row[] = [];
  private lastTick = 0;

  /** `empty`: no question asked yet (the first entry into an empty sky). */
  constructor(empty = false) {
    for (const q of empty ? [] : QUESTIONS) {
      const askedAt = Date.parse(q.askedAt);
      this.lastTick = Math.max(this.lastTick, askedAt);
      this.rows.push({
        id: q.id,
        question: q.question,
        answer: q.answer,
        route: q.route,
        askedAt,
        parentId: null,
      });
      this.suggest(q.id, q.next);
    }
  }

  /** Rows with a time asked, oldest first: the constellations of the sky. */
  asked(): readonly Row[] {
    return this.rows
      .filter((r) => r.askedAt !== null)
      .sort((a, b) => (a.askedAt ?? 0) - (b.askedAt ?? 0) || a.id - b.id);
  }

  /** One page of the list, 1-based, newest first. */
  page(page: number, size: number): readonly Row[] {
    return [...this.asked()].reverse().slice((page - 1) * size, page * size);
  }

  /** A question that has been asked (not a bare suggestion). */
  get(id: number): Row | undefined {
    return this.rows.find((r) => r.id === id && r.askedAt !== null);
  }

  /** The texts of the suggestions after question `id`, in order. */
  suggestionsOf(id: number): string[] {
    return this.children(id).map((r) => r.question);
  }

  /** Suggestion `n` (1-based) of question `id`. */
  suggestion(id: number, n: number): Row | undefined {
    return this.children(id)[n - 1];
  }

  /**
   * Answer `body`: into row `into` when given (a suggestion asked for the first time), else into a new row
   * after `parentId`. Nothing is kept when `dry`. Returns the row and its three suggested next questions.
   */
  write(body: string, parentId: number | null, into: Row | null, dry: boolean): [Row, string[]] {
    const id = into?.id ?? this.rows.reduce((top, r) => Math.max(top, r.id), 0) + 1;
    const start = (id * ROUTE_SPREAD) % (KNOWLEDGE.length - ROUTE_LENGTH);
    this.lastTick = Math.max(Date.now(), this.lastTick + 1);
    const row: Row = {
      id,
      question: body,
      answer: `Выдуманный ответ на «${body}» для разработки неба.`,
      route: sceneRoute(body) ?? KNOWLEDGE.slice(start, start + ROUTE_LENGTH).map((entry) => entry.id),
      askedAt: this.lastTick,
      parentId: into === null ? parentId : into.parentId,
    };
    const next = suggestionsAfter(body);
    if (dry) return [row, next];
    this.rows = into === null ? [...this.rows, row] : this.rows.map((r) => (r.id === id ? row : r));
    this.suggest(id, next);
    return [row, next];
  }

  private children(id: number): Row[] {
    return this.rows.filter((r) => r.parentId === id).sort((a, b) => a.id - b.id);
  }

  private suggest(parentId: number, texts: readonly string[]): void {
    for (const question of texts) {
      const id = this.rows.reduce((top, r) => Math.max(top, r.id), 0) + 1;
      this.rows.push({ id, question, answer: '', route: [], askedAt: null, parentId });
    }
  }
}
