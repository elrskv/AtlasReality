// A 5xx of the search by number (GET /api/questions/by-submission/{number}) tells nothing of whether the
// send was written: clarification 18 forgets the number only on an answer, a new question or 422, so the
// number stays and «Повторить» sends the same send with it (TD-40). A 5xx of the send itself stays final as
// clarification 18 lists it; whether it should keep the number too is the author's to decide (TD-43).

import { describe, expect, it } from 'vitest';
import { numberOfSend, refused, setup } from './askingTesting';
import { fail } from './result';

describe('a 5xx of the search by number', () => {
  it.each([
    [500, 'internal'],
    [502, 'bad-gateway'],
    [504, 'gateway-timeout'],
  ])('%i keeps the number and offers «Повторить»', async (status, code) => {
    const s = setup({
      ask: () => Promise.resolve(fail('offline', 'нет связи')),
      bySubmission: () => Promise.resolve(refused(status, code, 'сбой')),
    });
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'сбой' });
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1) });
    expect(s.asking.canRepeat.value).toBe(true);
  });
});
