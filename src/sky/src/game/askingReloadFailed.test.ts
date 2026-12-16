// F001 1.4, clarification 18, TD-43: a page reloaded after a send ended in 5xx does not wait out the window of
// the search: it looks for the number once. 200 gives the answer, 409 searches on, 404 gives «ответ не найден»
// with «Повторить», 5xx gives the service's text with «Повторить», no connection searches on (200 s from
// the reload, the fog standing). The number is kept in every case but 200.

import { describe, expect, it } from 'vitest';
import { answered, numberOfSend, refused, setup, type Setup } from './askingTesting';
import type { AnsweredQuestion } from './model';
import { SEARCH_FOR_MS, type PendingQuestion } from './pending';
import { fail, ok, type Result } from './result';

const NUMBER = numberOfSend(9);
const RELOAD_AT = 500_000;
const noted: PendingQuestion = {
  number: NUMBER,
  sent: { kind: 'own', text: 'вопрос' },
  sentAt: 0,
  failed: true,
};

/** A reloaded page whose note says the send ended in 5xx; the service's search answers `replies` in turn. */
function reloaded(replies: Result<AnsweredQuestion>[]): Setup & { looks: () => number } {
  let looks = 0;
  const s = setup({
    bySubmission: () => {
      const reply = replies[Math.min(looks, replies.length - 1)];
      looks += 1;
      return Promise.resolve(reply ?? refused(404, 'not-found', 'нет'));
    },
  });
  s.clock.time = RELOAD_AT;
  s.pending.held = noted;
  return { ...s, looks: () => looks };
}

describe('a reload after a send that ended in 5xx', () => {
  it('200 gives the answer and forgets the number', async () => {
    const s = reloaded([ok(answered(1, 'вопрос', 1))]);
    await s.asking.start(s.service.sky());
    expect(s.looks()).toBe(1);
    expect(s.pending.held).toBeNull();
    expect(s.asking.busy.value).toBe(false);
    expect(s.asking.lastAnswer.value?.id).toBe(1);
  });

  it('409 searches on as usual, for 200 seconds from the reload, the field busy meanwhile', async () => {
    const s = reloaded([refused(409, 'question-in-progress', 'пишется'), ok(answered(1, 'вопрос', 1))]);
    await s.asking.start(s.service.sky());
    expect(s.looks()).toBe(2);
    expect(s.asking.lastAnswer.value?.id).toBe(1);
    expect(s.pending.held).toBeNull();
  });

  it('409 for ever gives «ответ не найден» 200 seconds after the reload, not after the send', async () => {
    const s = reloaded([refused(409, 'question-in-progress', 'пишется')]);
    await s.asking.start(s.service.sky());
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.clock.time - RELOAD_AT).toBeGreaterThanOrEqual(SEARCH_FOR_MS);
    expect(s.pending.held?.number).toBe(NUMBER);
  });

  it('404 at once gives «ответ не найден» and «Повторить», with one look', async () => {
    const s = reloaded([refused(404, 'not-found', 'нет такого')]);
    await s.asking.start(s.service.sky());
    expect(s.looks()).toBe(1);
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.asking.busy.value).toBe(false);
    expect(s.pending.held?.number).toBe(NUMBER);
  });

  it('5xx gives the service text and «Повторить», with one look', async () => {
    const s = reloaded([refused(502, 'ai-bad-answer', 'сбой сервиса')]);
    await s.asking.start(s.service.sky());
    expect(s.looks()).toBe(1);
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'сбой сервиса' });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.pending.held?.number).toBe(NUMBER);
  });

  it('no connection searches on, 200 seconds from the reload, and then finds the answer', async () => {
    const lost = fail<AnsweredQuestion>('offline', 'нет связи');
    const s = reloaded([lost, lost, ok(answered(1, 'вопрос', 1))]);
    await s.asking.start(s.service.sky());
    expect(s.looks()).toBe(3);
    expect(s.asking.lastAnswer.value?.id).toBe(1);
  });

  it('another 4xx is final: the text, no «Повторить», the number forgotten', async () => {
    const s = reloaded([refused(400, 'bad-request', 'так нельзя')]);
    await s.asking.start(s.service.sky());
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'так нельзя' });
    expect(s.asking.canRepeat.value).toBe(false);
    expect(s.pending.held).toBeNull();
  });

  it('«Повторить» after it sends the same number as a new send, with no mark of the 5xx', async () => {
    const s = reloaded([refused(404, 'not-found', 'нет такого')]);
    await s.asking.start(s.service.sky());
    await s.asking.repeat();
    expect(s.service.sent).toEqual([NUMBER]);
    expect(s.pending.saved.at(0)).not.toHaveProperty('failed');
    expect(s.pending.held).toBeNull();
  });
});

describe('a send that ends in 5xx', () => {
  it('is noted as such, with its number, so that a reload does not wait', async () => {
    const s = setup({ ask: () => Promise.resolve(refused(500, 'internal', 'сбой')) });
    await s.asking.ask('вопрос');
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1), failed: true });
  });

  it('a 5xx of the search by number is noted too', async () => {
    const s = setup({
      ask: () => Promise.resolve(fail('offline', 'нет связи')),
      bySubmission: () => Promise.resolve(refused(500, 'internal', 'сбой')),
    });
    await s.asking.ask('вопрос');
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1), failed: true });
  });

  it('a lost connection is not noted as 5xx', async () => {
    const s = setup({
      ask: () => Promise.resolve(fail('offline', 'нет связи')),
      bySubmission: () => Promise.resolve(refused(404, 'not-found', 'нет')),
    });
    await s.asking.ask('вопрос');
    expect(s.pending.held).not.toHaveProperty('failed');
  });
});
