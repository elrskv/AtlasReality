// Shared ground for the tests of asking. Only tests import this module.

import { signal } from '@preact/signals-core';
import { Asking, type AnswerStage } from './asking';
import type { AnsweredQuestion, QuestionId, SkySnapshot } from '../core/model';
import type { PendingQuestion, PendingStore } from './pending';
import type { AtlasApi, Entropy } from '../core/ports';
import { fail, ok, type Result } from '../core/result';
import { uuidV4 } from './submission';
import { InstantClock, starInfo, stubApi } from '../core/testing';

/** A pending question kept in memory. */
export class MemoryPending implements PendingStore {
  held: PendingQuestion | null = null;
  readonly saved: PendingQuestion[] = [];

  load(): PendingQuestion | null {
    return this.held;
  }

  save(pending: PendingQuestion): void {
    this.held = pending;
    this.saved.push(pending);
  }

  clear(): void {
    this.held = null;
  }
}

/** Bytes that differ on every call: the 1st call is all 1s, the 2nd all 2s, and so on. */
export class SequenceEntropy implements Entropy {
  private count = 0;

  bytes(size: number): Uint8Array {
    this.count += 1;
    return new Uint8Array(size).fill(this.count);
  }
}

/** The number of the `n`-th send made with `SequenceEntropy`. */
export const numberOfSend = (n: number): string => uuidV4(new Uint8Array(16).fill(n));

export const answered = (
  id: number,
  question: string,
  askedAt: number,
  next: AnsweredQuestion['next'] = ['one', 'two  spaced', 'three'],
): AnsweredQuestion => ({
  id,
  question,
  answer: `answer to ${question}`,
  verification: 'ai_created',
  route: [{ knowledge: 1, name: 'star 1', why: 'because' }],
  next,
  askedAt,
});

/** An error answer of the service, as the api layer gives it: the status, the code and the service's text. */
export const refused = (status: number, code: string | null, message: string): Result<never> =>
  fail('service', message, code, status);

/**
 * The service, the part of it the sending needs (B001 1.3): questions written by the number of the send. The
 * same number gets the written question back and the AI is not called again.
 */
export class StandIn {
  /** The questions written, by the number of the send. */
  readonly written = new Map<string, AnsweredQuestion>();
  /** The numbers of every `ask` and `askNext` that reached the service, in order. */
  readonly sent: string[] = [];
  /** How many times the AI was called. */
  aiCalls = 0;

  /** The AI answers `text` and the question is written under `number`. */
  write(number: string, text: string): AnsweredQuestion {
    this.aiCalls += 1;
    const row = answered(this.written.size + 1, text, 1_000 + this.written.size);
    this.written.set(number, row);
    return row;
  }

  /** The sky of a writing service: each question written has its constellation. */
  sky(): SkySnapshot {
    const rows = [...this.written.values()];
    const steps = (row: AnsweredQuestion): number[] => row.route.map((step) => step.knowledge);
    return {
      constellations: rows.map((row) => ({ questionId: row.id, question: row.question, steps: steps(row) })),
      stars: [...new Set(rows.flatMap(steps))].map((id) => starInfo(id)),
      standingAt: null,
    };
  }

  private answerTo(number: string, text: string): Promise<Result<AnsweredQuestion>> {
    this.sent.push(number);
    return Promise.resolve(ok(this.written.get(number) ?? this.write(number, text)));
  }

  api(overrides: Partial<AtlasApi> = {}): AtlasApi {
    return stubApi({
      ask: (text, number) => this.answerTo(number, text),
      askNext: (id, n, number) => this.answerTo(number, `next ${String(id)}.${String(n)}`),
      bySubmission: (number) => {
        const row = this.written.get(number);
        return Promise.resolve(row === undefined ? refused(404, 'not-found', 'no such question') : ok(row));
      },
      ...overrides,
    });
  }
}

/** A stage that only tells what was laid; the answer window is opened by the test (`openAnswer`). */
export function layingStage(
  onLaid: (sky: SkySnapshot, id: QuestionId) => void = () => undefined,
): AnswerStage {
  return {
    ready: signal(false),
    revealing: signal(false),
    waiting: () => undefined,
    received: () => undefined,
    laid: (sky, id) => {
      onLaid(sky, id);
      return Promise.resolve();
    },
    failed: () => undefined,
    restore: () => Promise.resolve(null),
    reread: () => Promise.resolve(null),
    forget: () => undefined,
  };
}

export const apiOver = (overrides: Partial<AtlasApi>): AtlasApi => stubApi(overrides);

export interface Setup {
  readonly asking: Asking;
  readonly pending: MemoryPending;
  readonly laid: { sky: SkySnapshot; id: number }[];
  readonly service: StandIn;
  readonly clock: InstantClock;
}

/**
 * An asking over `service`; `overrides` change what the api does. The sky it reads again has what the
 * service wrote (an answer given by an override is not on it: the service did not keep it).
 */
export function setup(overrides: Partial<AtlasApi> = {}, service = new StandIn()): Setup {
  const pending = new MemoryPending();
  const laid: { sky: SkySnapshot; id: number }[] = [];
  const clock = new InstantClock();
  const stage = layingStage((snapshot, id) => {
    laid.push({ sky: snapshot, id });
  });
  const api = service.api({ sky: () => Promise.resolve(ok(service.sky())), ...overrides });
  return {
    asking: new Asking(api, clock, pending, stage, new SequenceEntropy()),
    pending,
    laid,
    service,
    clock,
  };
}
