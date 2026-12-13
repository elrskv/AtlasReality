// The game's port AtlasApi over the nine addresses of spec B001. The only place with the service's
// addresses (frontend standard, section 2).

import type { AnsweredQuestion, KnowledgeId, QuestionId } from '../game/model';
import type { AtlasApi } from '../game/ports';
import {
  decodeAnswer,
  decodeArrival,
  decodeKnowledge,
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
/** The service does not know the question: on a dry run, an answer it did not keep. */
const NOT_FOUND = 404;

export function createAtlasApi(options: HttpOptions): AtlasApi {
  const at = (part: number | string): string => encodeURIComponent(String(part));
  const get = <T>(path: string, decode: Decoder<T, unknown>, timeoutMs = CALL_TIMEOUT_MS) =>
    call(options, { method: 'GET', path, decode, timeoutMs: Math.min(timeoutMs, CALL_TIMEOUT_MS) });
  const post = <T>(path: string, decode: Decoder<T, unknown>, body?: unknown, timeoutMs = CALL_TIMEOUT_MS) =>
    call(options, { method: 'POST', path, decode, body, timeoutMs });
  const write = (path: string) => post(path, decodeWritten, undefined, AI_CALL_TIMEOUT_MS); // the AI writes a card
  // A question goes with the number of its send: a retry of the same send gets the written question back.
  const postQuestion = (
    path: string,
    submission: string,
    body?: unknown,
  ): Promise<Result<AnsweredQuestion>> =>
    call(options, {
      method: 'POST',
      path,
      decode: decodeAnswer,
      body,
      headers: { 'Idempotency-Key': submission },
      timeoutMs: AI_CALL_TIMEOUT_MS,
    });
  // A dry run keeps no question, so the service knows no next question of a trial answer (BUG-009): the
  // next questions of the answers given in this dry run, by the answer's number, are asked as questions
  // of their own — in a dry run too. After a reload this page no longer knows which answers were trials:
  // a next question the dry service answers with 404 is then asked as a question of its own.
  const trial = new Map<QuestionId, AnsweredQuestion['next']>();
  const remember = (result: Result<AnsweredQuestion>): Result<AnsweredQuestion> => {
    if (options.dryRun && result.ok) trial.set(result.value.id, result.value.next);
    return result;
  };
  const ask = (question: string, submission: string): Promise<Result<AnsweredQuestion>> =>
    postQuestion('/api/questions', submission, { question }).then(remember);
  return {
    sky: () => get('/api/sky', decodeSky),
    knowledge: (knowledge: KnowledgeId) => get(`/api/knowledge/${at(knowledge)}`, decodeKnowledge),
    ask,
    askNext: async (question: QuestionId, n: 1 | 2 | 3, submission: string, suggested: string) => {
      const known = trial.get(question)?.[n - 1];
      if (known !== undefined) return ask(known, submission);
      const path = `/api/questions/${at(question)}/next/${at(n)}`;
      const result = await postQuestion(path, submission);
      if (options.dryRun && !result.ok && result.error.status === NOT_FOUND)
        return ask(suggested, submission);
      return remember(result);
    },
    bySubmission: (submission: string, timeoutMs?: number) =>
      get(`/api/questions/by-submission/${at(submission)}`, decodeAnswer, timeoutMs),
    question: (question: QuestionId) => get(`/api/questions/${at(question)}`, decodeAnswer),
    trail: () => get('/api/trail', decodeTrail),
    fly: (to: KnowledgeId) => post('/api/trail/flights', decodeArrival, { to }),
    back: () => post('/api/trail/back', decodeArrival),
    writeCard: (knowledge: KnowledgeId) => write(`/api/knowledge/${at(knowledge)}/card`),
    writeMore: (knowledge: KnowledgeId) => write(`/api/knowledge/${at(knowledge)}/card/more`),
  };
}
