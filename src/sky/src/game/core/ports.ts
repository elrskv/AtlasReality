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
  WrittenKnowledge,
} from './model';
import type { Result } from './result';

/** The service of the atlas: the addresses of specs B001 and B003. Writing calls honour the dry run themselves. */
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
   * Ask suggested question `n` (1–3) from the answer to `id`, with the number of this send. Writes. Only
   * for an answer the service keeps: its 404 is final (clarification 18).
   */
  askNext(id: QuestionId, n: 1 | 2 | 3, submission: string): Promise<Result<AnsweredQuestion>>;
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
  /** Write the card of a knowledge (B003); the answer is the knowledge with its card. Slow: the AI writes. */
  writeCard(id: KnowledgeId): Promise<Result<WrittenKnowledge>>;
  /** Extend the card with one more paragraph («ещё», B003). Slow: the AI writes. */
  writeMore(id: KnowledgeId): Promise<Result<WrittenKnowledge>>;
  /** Ask the AI to propose links of a knowledge (B004); the answer is the knowledge, its `card` may be empty. Slow. */
  proposeLinks(id: KnowledgeId): Promise<Result<WrittenKnowledge>>;
}

/** How a writing ended, as the note keeps it for the tab that did not press. */
export interface WritingOutcome {
  readonly result: 'ready' | 'failed' | 'forgotten';
  /** When it ended, ms by the device's clock. */
  readonly at: number;
}

/** What the browser remembers of a press of «Написать карточку», «Ещё» or «Связи», to find the answer after a reload. */
export interface WritingNote {
  readonly id: KnowledgeId;
  readonly kind: 'card' | 'more' | 'links';
  /** The number of the tab that pressed (`TabId`); '' in a note written before tabs were told apart. */
  readonly tab: string;
  /** How the writing ended; `null` while it goes on. */
  readonly outcome: WritingOutcome | null;
  /** When it was pressed, ms by the device's clock. */
  readonly pressedAt: number;
  /** The sky has seen the service say the card is being written; while `busy`, the sign of the other operation. */
  readonly seenWriting: boolean;
  /** A random mark of the press: a tab changes or erases only the note it wrote. */
  readonly op: string;
  /**
   * The press waits for the other operation (409 with its code): the note is read by the wait, not by the search
   * table, and its own request is still to be sent once. Absent when false.
   */
  readonly busy?: true;
}

/** The notes of the writings in progress, one per knowledge. A store that does not work holds no notes, silently. */
export interface WritingNotes {
  /** Every note found. */
  load(): readonly WritingNote[];
  /** A press: writes the note, replacing any note of the same knowledge. */
  save(note: WritingNote): void;
  /** Changes the note of `note.id` only if the stored one has the same `op`. */
  update(note: WritingNote): void;
  /** Erases the note of `id` only if the stored one has the same `op`. */
  remove(id: KnowledgeId, op: string): void;
  /** Writes the outcome into the note of `note.id` with the same `op`, without erasing it. */
  settle(note: WritingNote, outcome: WritingOutcome): void;
}

/** The number of this browser tab: the same for the whole life of the page, different in another tab. */
export interface TabId {
  get(): string;
}

/** Whether the author is typing in a field now (a window must not be opened under their hands). */
export interface FieldFocus {
  inField(): boolean;
}

/** The end of a writing, as the writing machine tells it. */
export interface WritingEnd {
  readonly id: KnowledgeId;
  readonly kind: WritingNote['kind'];
  readonly result: 'ready' | 'failed';
  /** This tab pressed the button. */
  readonly own: boolean;
  /** The name of the knowledge; '' when none is known yet. */
  readonly name: string;
  /** What a message adds after the name of a failure; '' when the window's text says it already. */
  readonly reason: string;
  /** A trial answer of links whose every way leads to new knowledge, which the sky does not have: nothing to show. */
  readonly onlyNew?: boolean;
}

/** Where the end of a writing is told: the one place that decides what the author sees (plan F002 1.2, decision 1). */
export interface OutcomeSink {
  settled(end: WritingEnd): void;
  /** «Повторить» of that knowledge was pressed: its failure no longer stands. */
  retried(id: KnowledgeId): void;
}

/** Whether the page is in front of the author (a hidden tab does not poll). */
export interface PageSight {
  visible(): boolean;
  /** Calls `listener` when the page is shown or hidden; returns the way to stop. */
  onChange(listener: () => void): () => void;
}

/** The device's buzz when a card is ready (spec F002); does nothing where there is none. */
export interface CardBuzz {
  buzz(): void;
}

/** Where the writing of a card shows as the ring and the burst around its star (implemented by `CardLoaders`). */
export interface LoaderSink {
  /**
   * The writing began: `pressedAt` by the device's clock, `p50Seconds` the service's median; `null` for a search
   * of links, which has none — no ring, no burst (F002 1.2, clarification 24).
   */
  begin(id: KnowledgeId, pressedAt: number, p50Seconds: number | null): void;
  /** The card is ready at `atMs`. */
  ready(id: KnowledgeId, atMs: number): void;
  /** The writing failed at `atMs`. */
  failed(id: KnowledgeId, atMs: number): void;
}

/** The short messages about the end of a writing (implemented by `Notices`). */
export interface NoticeSink {
  written(id: KnowledgeId, name: string): void;
  extended(id: KnowledgeId, name: string): void;
  failed(id: KnowledgeId, name: string, text: string): void;
  moreFailed(id: KnowledgeId, name: string, text: string): void;
  /** «Повторить» of that knowledge was pressed: its failure no longer stands. */
  retried(id: KnowledgeId): void;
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
