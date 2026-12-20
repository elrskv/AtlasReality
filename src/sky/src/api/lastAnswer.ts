// The last answer, kept in the tab's session storage so that a reload keeps the «Ответ» button (spec F001,
// clarification 27). The rules of the record live in the game (`game/lastAnswer.ts`); this module only keeps
// it and reads it back without trusting what it finds. Storage may be missing or full (a private tab): then
// nothing is kept. A dry page keeps its record apart, because the service keeps no answer of a dry run.

import type { LastAnswer, AnswerStore } from '../game/reveal/lastAnswer';
import { VERIFICATIONS, type AnsweredQuestion, type RouteStep, type Verification } from '../game/core/model';
import type { SessionStorageLike } from './pending';

const KEY = 'atlas.last-answer.v1';

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null;

const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : null;

const verification = (value: unknown): Verification | null =>
  VERIFICATIONS.find((known) => known === value) ?? null;

function parseStep(value: unknown): RouteStep | null {
  const step = record(value);
  if (step === null) return null;
  const knowledge = number(step['knowledge']);
  const name = step['name'];
  const why = step['why'];
  return knowledge !== null && typeof name === 'string' && typeof why === 'string'
    ? { knowledge, name, why }
    : null;
}

function parseNext(value: unknown): AnsweredQuestion['next'] | null {
  if (!Array.isArray(value)) return null;
  const items: unknown[] = value;
  if (items.length === 0) return [];
  const [a, b, c] = items;
  return items.length === 3 && typeof a === 'string' && typeof b === 'string' && typeof c === 'string'
    ? [a, b, c]
    : null;
}

function parseAnswer(value: unknown): AnsweredQuestion | null {
  const found = record(value);
  if (found === null || !Array.isArray(found['route'])) return null;
  const id = number(found['id']);
  const question = found['question'];
  const text = found['answer'];
  const checked = verification(found['verification']);
  const next = parseNext(found['next']);
  const askedAt = found['askedAt'];
  const steps = found['route'].map(parseStep);
  const route = steps.filter((step) => step !== null);
  if (id === null || typeof question !== 'string' || typeof text !== 'string') return null;
  if (checked === null || next === null || route.length !== steps.length) return null;
  if (typeof askedAt !== 'number' || !Number.isFinite(askedAt)) return null;
  return { id, question, answer: text, verification: checked, route, next, askedAt };
}

/**
 * The record as read back: anything that is not exactly a last answer of this page is ignored. A dry page's
 * record carries the whole answer, a real page's never does (the service keeps the text).
 */
function parse(text: string | null, dryRun: boolean): LastAnswer | null {
  if (text === null) return null;
  try {
    const found = record(JSON.parse(text));
    if (found === null) return null;
    const questionId = number(found['questionId']);
    const revealed = found['revealed'];
    const laid = found['laid'];
    if (questionId === null || typeof revealed !== 'boolean') return null;
    if (laid !== undefined && typeof laid !== 'boolean') return null;
    const head = laid === undefined ? { questionId, revealed } : { questionId, revealed, laid };
    if (!dryRun) return found['answer'] === undefined ? head : null;
    const answer = parseAnswer(found['answer']);
    return answer === null ? null : { ...head, answer };
  } catch {
    return null;
  }
}

/**
 * The record of the page; `dryRun`: a dry page keeps its record apart, so that an answer the service did not
 * keep is never taken for one it did, and the other way round.
 */
export function sessionLastAnswer(storage: SessionStorageLike, dryRun = false): AnswerStore {
  const key = dryRun ? `${KEY}.dry` : KEY;
  return {
    load: () => {
      try {
        return parse(storage.getItem(key), dryRun);
      } catch {
        return null;
      }
    },
    save: (last) => {
      try {
        storage.setItem(key, JSON.stringify(last));
      } catch {
        // Not kept (a full storage leaves the old record in place): drop the old one, so that a reload never
        // brings back an answer older than this one; it then shows no «Ответ» button, nothing worse.
        try {
          storage.removeItem(key);
        } catch {
          // Nothing to remove from a storage that cannot be reached.
        }
      }
    },
    clear: () => {
      try {
        storage.removeItem(key);
      } catch {
        // Nothing to remove from a storage that cannot be reached.
      }
    },
  };
}
