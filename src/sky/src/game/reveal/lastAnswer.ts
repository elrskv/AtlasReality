// The last answer the sky received, kept for the tab so that a reload keeps the «Ответ» button (spec F001,
// clarification 27). It is apart from the number of a send, which is forgotten when the answer comes. The
// record holds the number of the question and whether the reveal has finished; on the dry page the service
// keeps nothing, so the record holds the whole answer too. It lives until the answer to the next question.

import type { AnsweredQuestion, QuestionId, SkySnapshot } from '../core/model';
import type { AtlasApi } from '../core/ports';

export interface LastAnswer {
  readonly questionId: QuestionId;
  /** The constellation has shown itself to the end: a reload does not show it again. */
  readonly revealed: boolean;
  /**
   * The sky has read the route of the answer (state `laid`); without it, and not revealed, the answer is only
   * `received`. An old record without this field is read as not laid. A reload restarts the reveal in both.
   */
  readonly laid?: boolean;
  /** Only on the dry page: the answer itself, which the service does not keep. */
  readonly answer?: AnsweredQuestion;
}

/** Where the last answer waits; in the browser, the session's storage. */
export interface AnswerStore {
  load(): LastAnswer | null;
  save(record: LastAnswer): void;
  clear(): void;
}

/** A record read back at the start of the page. */
export interface Restored {
  readonly record: LastAnswer;
  /** The answer's text and route; `null` when the service could not give it now (the button still shows). */
  readonly answer: AnsweredQuestion | null;
}

/**
 * What the page makes of `record` at its start, or `null` when the record is to be forgotten: its question is
 * not on the sky `sky` (a copy of the database was made anew). A dry record is never forgotten that way: a dry
 * question is never in the snapshot. Its answer is in the record; otherwise the service is asked for it.
 */
export async function restore(
  sky: SkySnapshot,
  record: LastAnswer | null,
  api: AtlasApi,
): Promise<Restored | null> {
  if (record === null) return null;
  if (record.answer !== undefined) return { record, answer: record.answer };
  if (!sky.constellations.some((c) => c.questionId === record.questionId)) return null;
  const found = await api.question(record.questionId);
  return { record, answer: found.ok ? found.value : null };
}
