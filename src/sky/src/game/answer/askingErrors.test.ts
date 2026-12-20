// Errors of the service in a send of a question, told as the service said them (spec F001, clarifications 18
// and 24): 422 forgets the number, every other 4xx is final (a 5xx keeps the number, §163:
// askingServerFailure.test.ts), an unreadable answer is looked for.

import { describe, expect, it } from 'vitest';
import { numberOfSend, refused, setup, StandIn } from './askingTesting';
import { fail, ok } from '../core/result';

describe('errors of the service, told as they are', () => {
  it('forgets the number at 422 submission-mismatch, tells the text, and asks anew with another number', async () => {
    const service = new StandIn();
    let tries = 0;
    const s = setup(
      {
        ask: (text, number) => {
          tries += 1;
          return tries === 1
            ? Promise.resolve(refused(422, 'submission-mismatch', 'номер отправки уже занят другим вопросом'))
            : Promise.resolve(ok(service.write(number, text)));
        },
      },
      service,
    );
    s.asking.setDraft('вопрос');
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({
      reason: 'service',
      message: 'номер отправки уже занят другим вопросом',
    });
    expect(s.pending.held).toBeNull();
    expect(s.asking.canRepeat.value).toBe(false);
    // The failure stands in its own line: the field is not reopened, the text is kept.
    expect(s.asking.fieldOpen.value).toBe(false);
    expect(s.asking.draft.value).toBe('вопрос');
    await s.asking.repeat();
    expect(tries).toBe(1);
    await s.asking.ask('вопрос');
    expect(s.pending.saved.map((p) => p.number)).toEqual([numberOfSend(1), numberOfSend(2)]);
  });

  // A 5xx keeps the number for «Повторить» (§163): askingServerFailure.test.ts.
  it('takes every other 4xx as final: the text as is, no button, no number, no search', async () => {
    const cases: [number, string | null][] = [
      [400, 'invalid-input'],
      [403, 'forbidden-origin'],
      [404, 'not-found'],
      [409, 'http-409'],
    ];
    for (const [status, code] of cases) {
      let looked = false;
      const s = setup({
        ask: () => Promise.resolve(refused(status, code, `текст сервиса ${String(status)}`)),
        bySubmission: () => {
          looked = true;
          return Promise.resolve(refused(404, 'not-found', 'нет'));
        },
      });
      await s.asking.ask('вопрос');
      expect(s.asking.failure.value).toEqual({
        reason: 'service',
        message: `текст сервиса ${String(status)}`,
      });
      expect(s.asking.canRepeat.value).toBe(false);
      expect(s.pending.held).toBeNull();
      expect(looked).toBe(false);
      expect(s.asking.fieldOpen.value).toBe(false);
    }
  });

  it('looks by the number when the answer could not be read', async () => {
    const service = new StandIn();
    const s = setup(
      {
        ask: (text, number) => {
          service.write(number, text);
          return Promise.resolve(fail('service', 'не по форме'));
        },
      },
      service,
    );
    await s.asking.ask('вопрос');
    s.asking.openAnswer();
    expect(s.asking.answer.value?.id).toBe(1);
  });
});
