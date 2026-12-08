// The game's port AtlasApi over the nine addresses of spec B001. The only place with the service's
// addresses (frontend standard, section 2).

import type { KnowledgeId, QuestionId } from '../game/model';
import type { AtlasApi } from '../game/ports';
import {
  decodeAnswer,
  decodeArrival,
  decodeKnowledge,
  decodeQuestions,
  decodeSky,
  decodeTrail,
} from './contract';
import { call, type HttpOptions } from './http';

/** How long a call without the AI may take before the atlas counts as silent, ms. */
export const CALL_TIMEOUT_MS = 15_000;
/** How long a question may take: the service waits up to 180 s for the AI (B001 plan), plus a margin, ms. */
export const AI_CALL_TIMEOUT_MS = 200_000;

export function createAtlasApi(options: HttpOptions): AtlasApi {
  const at = (n: number): string => encodeURIComponent(String(n));
  const timeoutMs = CALL_TIMEOUT_MS;
  return {
    sky: () => call(options, { method: 'GET', path: '/api/sky', decode: decodeSky, timeoutMs }),
    knowledge: (knowledge: KnowledgeId) =>
      call(options, {
        method: 'GET',
        path: `/api/knowledge/${at(knowledge)}`,
        decode: decodeKnowledge,
        timeoutMs,
      }),
    ask: (question: string) =>
      call(options, {
        method: 'POST',
        path: '/api/questions',
        decode: decodeAnswer,
        body: { question },
        timeoutMs: AI_CALL_TIMEOUT_MS,
      }),
    askNext: (question: QuestionId, n: 1 | 2 | 3) =>
      call(options, {
        method: 'POST',
        path: `/api/questions/${at(question)}/next/${at(n)}`,
        decode: decodeAnswer,
        timeoutMs: AI_CALL_TIMEOUT_MS,
      }),
    questions: () =>
      call(options, { method: 'GET', path: '/api/questions', decode: decodeQuestions, timeoutMs }),
    question: (question: QuestionId) =>
      call(options, {
        method: 'GET',
        path: `/api/questions/${at(question)}`,
        decode: decodeAnswer,
        timeoutMs,
      }),
    trail: () => call(options, { method: 'GET', path: '/api/trail', decode: decodeTrail, timeoutMs }),
    fly: (to: KnowledgeId) =>
      call(options, {
        method: 'POST',
        path: '/api/trail/flights',
        decode: decodeArrival,
        body: { to },
        timeoutMs,
      }),
    back: () => call(options, { method: 'POST', path: '/api/trail/back', decode: decodeArrival, timeoutMs }),
  };
}
