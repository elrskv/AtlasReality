import { describe, expect, it, vi } from 'vitest';
import type { AnsweredQuestion, SkySnapshot } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { fail, ok } from '../core/result';
import { restore, type LastAnswer } from './lastAnswer';
import { stubApi } from '../core/testing';

const answer: AnsweredQuestion = {
  id: 7,
  question: 'Что такое свет?',
  answer: 'Свет — это волна.',
  verification: 'ai_created',
  route: [{ knowledge: 1, name: 'Свет', why: 'начало' }],
  next: ['a', 'b', 'c'],
  askedAt: 1_000,
};

const sky = (questionIds: number[]): SkySnapshot => ({
  constellations: questionIds.map((questionId) => ({ questionId, question: 'q', steps: [1] })),
  stars: [],
  standingAt: null,
});

const apiWith = (question: AtlasApi['question']): AtlasApi => stubApi({ question });

describe('restore', () => {
  it('forgets nothing and asks nothing when there is no record', async () => {
    const question = vi.fn();
    expect(await restore(sky([7]), null, apiWith(question))).toBeNull();
    expect(question).not.toHaveBeenCalled();
  });

  it('takes the text of an answer from the service when its question is on the sky', async () => {
    const question = vi.fn(() => Promise.resolve(ok(answer)));
    const record: LastAnswer = { questionId: 7, revealed: false };
    expect(await restore(sky([3, 7]), record, apiWith(question))).toEqual({ record, answer });
    expect(question).toHaveBeenCalledWith(7);
  });

  it('forgets a record whose question is not in the snapshot, without asking the service', async () => {
    const question = vi.fn();
    expect(await restore(sky([3]), { questionId: 7, revealed: true }, apiWith(question))).toBeNull();
    expect(question).not.toHaveBeenCalled();
  });

  it('keeps the record when the service cannot give the text now', async () => {
    const question = vi.fn(() => Promise.resolve(fail<AnsweredQuestion>('offline', 'нет связи')));
    const record: LastAnswer = { questionId: 7, revealed: true };
    expect(await restore(sky([7]), record, apiWith(question))).toEqual({ record, answer: null });
  });

  it('does not apply the snapshot rule to a dry record, and takes its answer from the record', async () => {
    const question = vi.fn();
    const record: LastAnswer = { questionId: 2 ** 40, revealed: true, answer };
    expect(await restore(sky([]), record, apiWith(question))).toEqual({ record, answer });
    expect(question).not.toHaveBeenCalled();
  });
});
