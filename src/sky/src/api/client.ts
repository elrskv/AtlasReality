// The game's port AtlasApi over the nine addresses of spec B001. The only place with the service's
// addresses (frontend standard, section 2).

import type { AnsweredQuestion, KnowledgeId, QuestionId } from '../game/core/model';
import type { AtlasApi } from '../game/core/ports';
import {
  decodeAnswer,
  decodeArrival,
  decodeKnowledge,
  decodeProposed,
  decodeSky,
  decodeTrail,
  decodeWritten,
} from './contract';
import type { Result } from '../game/core/result';
import type { Decoder } from './decode';
import { call, type HttpOptions } from './http';

/** How long a call without the AI may take before the atlas counts as silent, ms. */
export const CALL_TIMEOUT_MS = 15_000;
/** How long a question may take: the service waits up to 180 s for the AI (B001 plan), plus a margin, ms. */
export const AI_CALL_TIMEOUT_MS = 200_000;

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
  // A next question of an answer the service did not keep (a dry run, BUG-009) never comes here: the game
  // sends it as a question of its own. So a next question's 404 is the service's own word, given as it is.
  return {
    sky: () => get('/api/sky', decodeSky),
    knowledge: (knowledge: KnowledgeId) => get(`/api/knowledge/${at(knowledge)}`, decodeKnowledge),
    ask: (question: string, submission: string) => postQuestion('/api/questions', submission, { question }),
    askNext: (question: QuestionId, n: 1 | 2 | 3, submission: string) =>
      postQuestion(`/api/questions/${at(question)}/next/${at(n)}`, submission),
    bySubmission: (submission: string, timeoutMs?: number) =>
      get(`/api/questions/by-submission/${at(submission)}`, decodeAnswer, timeoutMs),
    question: (question: QuestionId) => get(`/api/questions/${at(question)}`, decodeAnswer),
    trail: () => get('/api/trail', decodeTrail),
    fly: (to: KnowledgeId) => post('/api/trail/flights', decodeArrival, { to }),
    back: () => post('/api/trail/back', decodeArrival),
    writeCard: (knowledge: KnowledgeId) => write(`/api/knowledge/${at(knowledge)}/card`),
    writeMore: (knowledge: KnowledgeId) => write(`/api/knowledge/${at(knowledge)}/card/more`),
    proposeLinks: (knowledge: KnowledgeId) =>
      post(`/api/knowledge/${at(knowledge)}/links`, decodeProposed, undefined, AI_CALL_TIMEOUT_MS),
  };
}
