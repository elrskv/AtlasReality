// A 5xx of the send itself (POST /api/questions or /next/{n}) does not tell whether the question was
// written: the database may have committed it before the failure (the backend's answer to TD-40). The number
// stays, «Повторить» sends the same send with it, and the service gives the written question without the
// AI, or runs it afresh where nothing was written. A 4xx is final: the number is forgotten (clarification 18;
// the deviation from its list of final errors is recorded in TD-43).

import { describe, expect, it } from 'vitest';
import { numberOfSend, refused, setup, StandIn } from './askingTesting';
import { fail } from './result';

describe('a 5xx of the search by number', () => {
  it.each([
    [502, 'bad-gateway'],
    [504, 'gateway-timeout'],
  ])('%i keeps the number too: a gateway tells nothing of the send', async (status, code) => {
    const s = setup({
      ask: () => Promise.resolve(fail('offline', 'нет связи')),
      bySubmission: () => Promise.resolve(refused(status, code, 'шлюз не ответил')),
    });
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'шлюз не ответил' });
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1) });
    expect(s.asking.canRepeat.value).toBe(true);
  });
});

describe('a 5xx of the send itself', () => {
  it.each([
    [500, 'internal'],
    [502, 'ai-bad-answer'],
    [504, 'gateway-timeout'],
  ])('%i keeps the number and offers «Повторить»', async (status, code) => {
    const s = setup({ ask: () => Promise.resolve(refused(status, code, 'сбой')) });
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'сбой' });
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1) });
    expect(s.asking.canRepeat.value).toBe(true);
  });

  it('«Повторить» after a 500 that came once the question was written gets it without the AI', async () => {
    const service = new StandIn();
    let first = true;
    const s = setup(
      {
        ask: (text, number) => {
          if (!first) return service.api().ask(text, number);
          first = false;
          service.sent.push(number);
          service.write(number, text);
          return Promise.resolve(refused(500, 'internal', 'сбой'));
        },
      },
      service,
    );
    await s.asking.ask('вопрос');
    await s.asking.repeat();
    expect(service.sent).toEqual([numberOfSend(1), numberOfSend(1)]);
    expect(s.asking.answer.value?.id).toBe(1);
    expect(service.aiCalls).toBe(1);
    expect(s.pending.held).toBeNull();
  });

  it.each([
    [400, 'invalid-input'],
    [403, 'forbidden'],
    [422, 'submission-mismatch'],
  ])('%i is final: the number is forgotten, no «Повторить»', async (status, code) => {
    const s = setup({ ask: () => Promise.resolve(refused(status, code, 'нельзя')) });
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'нельзя' });
    expect(s.pending.held).toBeNull();
    expect(s.asking.canRepeat.value).toBe(false);
  });
});
