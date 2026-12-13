// What the game needs from the outside world, in the game's own words. The api layer implements
// AtlasApi over the service contract of spec B001; tests substitute their own.

import type {
  AnsweredQuestion,
  Arrival,
  KnowledgeId,
  KnowledgeView,
  QuestionId,
  SkySnapshot,
  Trail,
} from './model';
import type { Result } from './result';

/** The service of the atlas: the nine addresses of spec B001. Writing calls honour the dry run themselves. */
export interface AtlasApi {
  /** The author's sky: constellations, stars, where the author stands. */
  sky(): Promise<Result<SkySnapshot>>;
  /** A knowledge on arrival: areas, article start, first ways, the card if written. */
  knowledge(id: KnowledgeId): Promise<Result<KnowledgeView>>;
  /**
   * Ask a question; the answer comes with a route and three next questions. Writes. `submission` is the
   * number of this send (a UUID): the service gives the written question back for the same number instead
   * of asking the AI again.
   */
  ask(question: string, submission: string): Promise<Result<AnsweredQuestion>>;
  /**
   * Ask suggested question `n` (1–3) from the answer to `id`, with the number of this send. Writes.
   * `suggested` is the question's own text: a dry run asks it as a question of its own where the service
   * does not keep the answer `id` (BUG-009), also after a reload.
   */
  askNext(
    id: QuestionId,
    n: 1 | 2 | 3,
    submission: string,
    suggested: string,
  ): Promise<Result<AnsweredQuestion>>;
  /**
   * The question asked with this submission number, to find an answer after a lost connection. `timeoutMs`:
   * how long to wait for the reply, at most the usual time.
   */
  bySubmission(submission: string, timeoutMs?: number): Promise<Result<AnsweredQuestion>>;
  /** A question with its answer. */
  question(id: QuestionId): Promise<Result<AnsweredQuestion>>;
  /** Where the author stands in this session. */
  trail(): Promise<Result<Trail>>;
  /** Fly to a star. The first entry writes a visit. */
  fly(to: KnowledgeId): Promise<Result<Arrival>>;
  /** Back to the previous star. Writes only the session trail. */
  back(): Promise<Result<Arrival>>;
}

/** The device's short buzz on arrival (spec F001: on the phone); does nothing where there is none. */
export interface Haptics {
  arrive(): void;
}

/** Random bytes, from the device: the numbers of submissions are made of them (`game/submission.ts`). */
export interface Entropy {
  /** `count` random bytes. */
  bytes(count: number): Uint8Array;
}

/** Time, injected so that the rules can be tested without waiting. */
export interface Clock {
  /** Milliseconds since the epoch. */
  now(): number;
  /** Resolves after `ms` milliseconds. */
  wait(ms: number): Promise<void>;
}
