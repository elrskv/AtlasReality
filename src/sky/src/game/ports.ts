// What the game needs from the outside world, in the game's own words. The api layer implements
// AtlasApi over the service contract of spec B001; tests substitute their own.

import type {
  AnsweredQuestion,
  Arrival,
  KnowledgeId,
  KnowledgeView,
  QuestionId,
  QuestionSummary,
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
  /** Ask a question; the answer comes with a route and three next questions. Writes. */
  ask(question: string): Promise<Result<AnsweredQuestion>>;
  /** Ask suggested question `n` (1–3) from the answer to `id`. Writes. */
  askNext(id: QuestionId, n: 1 | 2 | 3): Promise<Result<AnsweredQuestion>>;
  /** One page of asked questions, newest first by the time asked: to find an answer after a lost connection. */
  questions(page: number, size: number): Promise<Result<readonly QuestionSummary[]>>;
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

/** Time, injected so that the rules can be tested without waiting. */
export interface Clock {
  /** Milliseconds since the epoch. */
  now(): number;
  /** Resolves after `ms` milliseconds. */
  wait(ms: number): Promise<void>;
}
