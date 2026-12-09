// Shared ground for the tests of asking. Only tests import this module.

import type { AnsweredQuestion, QuestionSummary } from './model';
import type { PendingQuestion, PendingStore } from './pending';
import type { AtlasApi } from './ports';
import { ok } from './result';
import { stubApi } from './testing';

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

/** The list as the service gives it: newest first by the time asked, then by number; read by page. */
export function listOf(rows: () => readonly AnsweredQuestion[], reads: number[] = []): Partial<AtlasApi> {
  return {
    questions: (page, size) => {
      reads.push(page);
      const sorted = [...rows()].sort((a, b) => b.askedAt - a.askedAt || b.id - a.id);
      const slice = sorted.slice((page - 1) * size, page * size);
      const summaries: QuestionSummary[] = slice.map((r) => ({
        id: r.id,
        question: r.question,
        askedAt: r.askedAt,
      }));
      return Promise.resolve(ok(summaries));
    },
    question: (id) => {
      const row = rows().find((r) => r.id === id);
      return Promise.resolve(
        row === undefined
          ? { ok: false as const, error: { kind: 'service' as const, message: 'no', code: 'not-found' } }
          : ok(row),
      );
    },
  };
}

export const apiOver = (overrides: Partial<AtlasApi>): AtlasApi => stubApi(overrides);
