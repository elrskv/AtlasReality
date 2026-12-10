// The game's port AtlasApi over the nine addresses of spec B001. The only place with the service's
// addresses (frontend standard, section 2).

import type { AnsweredQuestion, KnowledgeId, QuestionId } from '../game/model';
import type { AtlasApi } from '../game/ports';
import {
  decodeAnswer,
  decodeArrival,
  decodeKnowledge,
  decodeQuestions,
  decodeSky,
  decodeTrail,
  decodeWritten,
} from './contract';
import type { Result } from '../game/result';
import type { Decoder } from './decode';
import { call, type HttpOptions } from './http';

/** How long a call without the AI may take before the atlas counts as silent, ms. */
export const CALL_TIMEOUT_MS = 15_000;
/** How long a question may take: the service waits up to 180 s for the AI (B001 plan), plus a margin, ms. */
export const AI_CALL_TIMEOUT_MS = 200_000;

export function createAtlasApi(options: HttpOptions): AtlasApi {
  const at = (n: number): string => encodeURIComponent(String(n));
  const get = <T>(path: string, decode: Decoder<T, unknown>): Promise<Result<T>> =>
    call(options, { method: 'GET', path, decode, timeoutMs: CALL_TIMEOUT_MS });
  const post = <T>(path: string, decode: Decoder<T, unknown>, body?: unknown, timeoutMs = CALL_TIMEOUT_MS) =>
    call(options, { method: 'POST', path, decode, body, timeoutMs });
  // A dry run keeps no question, so the service knows no next question of a trial answer (BUG-009): the
  // next questions of the answers given in this dry run, by the answer's number, are asked as questions
  // of their own — in a dry run too.
  const trial = new Map<QuestionId, AnsweredQuestion['next']>();
  const remember = (result: Result<AnsweredQuestion>): Result<AnsweredQuestion> => {
    if (options.dryRun && result.ok) trial.set(result.value.id, result.value.next);
    return result;
  };
  const ask = (question: string): Promise<Result<AnsweredQuestion>> =>
    post('/api/questions', decodeAnswer, { question }, AI_CALL_TIMEOUT_MS).then(remember);
  return {
    sky: () => get('/api/sky', decodeSky),
    knowledge: (knowledge: KnowledgeId) => get(`/api/knowledge/${at(knowledge)}`, decodeKnowledge),
    ask,
    askNext: (question: QuestionId, n: 1 | 2 | 3) => {
      const suggested = trial.get(question)?.[n - 1];
      if (suggested !== undefined) return ask(suggested);
      const path = `/api/questions/${at(question)}/next/${at(n)}`;
      return post(path, decodeAnswer, undefined, AI_CALL_TIMEOUT_MS).then(remember);
    },
    questions: (page: number, size: number) =>
      get(`/api/questions?page=${at(page)}&size=${at(size)}`, decodeQuestions),
    question: (question: QuestionId) => get(`/api/questions/${at(question)}`, decodeAnswer),
    trail: () => get('/api/trail', decodeTrail),
    fly: (to: KnowledgeId) => post('/api/trail/flights', decodeArrival, { to }),
    back: () => post('/api/trail/back', decodeArrival),
    writeCard: (knowledge: KnowledgeId) =>
      post(`/api/knowledge/${at(knowledge)}/card`, decodeWritten, undefined, AI_CALL_TIMEOUT_MS),
    writeMore: (knowledge: KnowledgeId) =>
      post(`/api/knowledge/${at(knowledge)}/card/more`, decodeWritten, undefined, AI_CALL_TIMEOUT_MS),
  };
}
