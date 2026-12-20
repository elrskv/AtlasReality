// Finding the answer by the number of the send and «Повторить» (spec F001, clarification 18; criterion 3),
// over a stand-in of the service that keeps the questions written by the number (B001 1.3).

import { describe, expect, it } from 'vitest';
import { Asking } from './asking';
import {
  layingStage,
  numberOfSend,
  refused,
  SequenceEntropy,
  setup,
  StandIn,
  type Setup,
} from './askingTesting';
import { sky as skyOfTests } from '../journey/journeyTesting';
import type { AnsweredQuestion } from '../core/model';
import { SEARCH_FOR_MS } from './pending';
import { fail, ok } from '../core/result';
import { InstantClock } from '../core/testing';

/** The answer the button «Ответ» opens, which no longer opens by itself. */
const opened = (s: Setup): AnsweredQuestion | null => {
  s.asking.openAnswer();
  return s.asking.answer.value;
};

/** The reply of `ask` when the connection dropped after the service had written the question. */
const lostAfterWriting = (service: StandIn) => (text: string, number: string) => {
  service.write(number, text);
  return Promise.resolve(fail<never>('offline', 'нет связи'));
};

describe('finding the answer by the number', () => {
  it('finds the answer after a reload before it came, by the number kept in the session', async () => {
    const service = new StandIn();
    const before = setup(
      {
        ask: (text, number) => {
          service.write(number, text);
          return new Promise<never>(() => undefined);
        },
      },
      service,
    );
    void before.asking.ask('вопрос');
    const reloaded: number[] = [];
    const after = new Asking(
      service.api({ sky: () => Promise.resolve(ok(skyOfTests)) }),
      new InstantClock(),
      before.pending,
      layingStage((_sky, id) => {
        reloaded.push(id);
      }),
      new SequenceEntropy(),
    );
    await after.start(skyOfTests);
    after.openAnswer();
    expect(after.answer.value?.question).toBe('вопрос');
    expect(reloaded).toEqual([1]);
    expect(before.pending.held).toBeNull();
    expect(service.aiCalls).toBe(1);
  });

  it('looks for a send an older page kept by its number, and never offers to send it again', async () => {
    const s = setup({ bySubmission: () => Promise.resolve(refused(404, 'not-found', 'нет')) });
    s.pending.held = {
      number: numberOfSend(9),
      sent: { kind: 'own', text: 'вопрос' },
      sentAt: s.clock.now() - SEARCH_FOR_MS,
      seekOnly: true,
    };
    await s.asking.start(skyOfTests);
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    expect(s.asking.canRepeat.value).toBe(false);
    expect(s.pending.held).toBeNull();
    await s.asking.repeat();
    expect(s.service.aiCalls).toBe(0);
  });

  it('finds, for the same text asked twice, each one by its own number', async () => {
    const service = new StandIn();
    const s = setup({ ask: lostAfterWriting(service) }, service);
    await s.asking.ask('тот же текст');
    expect(opened(s)?.id).toBe(1);
    await s.asking.ask('тот же текст');
    expect(opened(s)?.id).toBe(2);
    expect([...service.written.keys()]).toEqual([numberOfSend(1), numberOfSend(2)]);
  });

  it('does not show the 404 and 409 of the search, only the answer at the end', async () => {
    const service = new StandIn();
    const seen: unknown[] = [];
    let looks = 0;
    const s: Setup = setup(
      {
        ask: lostAfterWriting(service),
        bySubmission: (number) => {
          seen.push(s.asking.failure.value);
          looks += 1;
          if (looks === 1) return Promise.resolve(refused(404, 'not-found', 'нет'));
          if (looks === 2) return Promise.resolve(refused(409, 'question-in-progress', 'ещё пишется'));
          const row = service.written.get(number);
          return Promise.resolve(row === undefined ? refused(404, 'not-found', 'нет') : ok(row));
        },
      },
      service,
    );
    await s.asking.ask('вопрос');
    expect(looks).toBe(3);
    expect(seen).toEqual([null, null, null]);
    expect(opened(s)?.id).toBe(1);
    expect(s.asking.failure.value).toBeNull();
  });

  it('tells a final error of the search as the service said it, and forgets the number', async () => {
    const s = setup({
      ask: () => Promise.resolve(fail('offline', 'нет связи')),
      bySubmission: () => Promise.resolve(refused(400, 'invalid-input', 'номер не годится')),
    });
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'номер не годится' });
    expect(s.pending.held).toBeNull();
    expect(s.asking.canRepeat.value).toBe(false);
  });

  // A 5xx of the search tells nothing of the send: the number stays (clarification 18, TD-40, TD-43).
  it('keeps the number after a 5xx of the search, and «Повторить» gets the written question without the AI', async () => {
    const service = new StandIn();
    let first = true;
    const s = setup(
      {
        ask: (text, number) => {
          if (!first) return service.api().ask(text, number);
          first = false;
          service.sent.push(number);
          service.write(number, text);
          return Promise.resolve(fail('offline', 'нет связи'));
        },
        bySubmission: () => Promise.resolve(refused(500, 'internal', 'сбой сервиса')),
      },
      service,
    );
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'сбой сервиса' });
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1) });
    expect(s.asking.canRepeat.value).toBe(true);
    await s.asking.repeat();
    expect(service.sent).toEqual([numberOfSend(1), numberOfSend(1)]);
    expect(opened(s)?.id).toBe(1);
    expect(service.aiCalls).toBe(1);
  });
});

describe('«Повторить»', () => {
  /** A search that finds nothing for 200 s: the answer is not found. */
  const notFound = async (service: StandIn, overrides: Parameters<typeof setup>[0] = {}) => {
    const s = setup({ ask: () => Promise.resolve(fail('offline', 'нет связи')), ...overrides }, service);
    await s.asking.ask('вопрос');
    return s;
  };

  it('says the answer was not found after 200 seconds and offers «Повторить»', async () => {
    const s = await notFound(new StandIn());
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.clock.time).toBeGreaterThanOrEqual(SEARCH_FOR_MS);
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1) });
  });

  it('goes with the same number, and gets the question the service wrote meanwhile without the AI', async () => {
    const service = new StandIn();
    let first = true;
    const s = setup(
      {
        ask: (text, number) => {
          if (!first) return service.api().ask(text, number);
          first = false;
          service.sent.push(number);
          // The first send is written late, after the sky stopped looking.
          service.write(number, text);
          return Promise.resolve(fail('offline', 'нет связи'));
        },
        bySubmission: () => Promise.resolve(refused(404, 'not-found', 'нет')),
      },
      service,
    );
    await s.asking.ask('вопрос');
    expect(s.asking.canRepeat.value).toBe(true);
    await s.asking.repeat();
    expect(service.sent).toEqual([numberOfSend(1), numberOfSend(1)]);
    expect(opened(s)?.id).toBe(1);
    expect(service.aiCalls).toBe(1);
    expect(s.pending.held).toBeNull();
  });

  it('goes with the same Idempotency-Key, opens a new window, and looks again after 409', async () => {
    const service = new StandIn();
    let posts = 0;
    let looksAfter = 0;
    const s: Setup = setup(
      {
        ask: (_text, number) => {
          posts += 1;
          service.sent.push(number);
          // The first send is lost; at «Повторить» the first is still being written.
          return Promise.resolve(
            posts === 1 ? fail('offline', 'нет связи') : refused(409, 'question-in-progress', 'пишется'),
          );
        },
        bySubmission: (number) => {
          // Nothing for the whole first window; after «Повторить»: 409 once, then the written question.
          if (posts < 2) return Promise.resolve(refused(404, 'not-found', 'нет'));
          looksAfter += 1;
          if (looksAfter === 1) {
            service.write(number, 'вопрос');
            return Promise.resolve(refused(409, 'question-in-progress', 'пишется'));
          }
          const row = service.written.get(number);
          return Promise.resolve(row === undefined ? refused(404, 'not-found', 'нет') : ok(row));
        },
      },
      service,
    );
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    const firstWindowEnded = s.clock.time;
    await s.asking.repeat();
    expect(service.sent).toEqual([numberOfSend(1), numberOfSend(1)]);
    expect(s.pending.saved.at(-1)).toMatchObject({ number: numberOfSend(1), sentAt: firstWindowEnded });
    expect(looksAfter).toBe(2);
    expect(opened(s)?.question).toBe('вопрос');
    expect(s.asking.failure.value).toBeNull();
    expect(service.aiCalls).toBe(1);
    expect(s.pending.held).toBeNull();
  });

  it('takes a 409 question-in-progress of the send itself as «look for it by the number»', async () => {
    const service = new StandIn();
    let looks = 0;
    const s: Setup = setup(
      {
        ask: (text, number) => {
          service.write(number, text);
          return Promise.resolve(refused(409, 'question-in-progress', 'пишется'));
        },
        bySubmission: (number) => {
          looks += 1;
          const row = service.written.get(number);
          return Promise.resolve(row === undefined || looks < 2 ? refused(409, 'x', 'пишется') : ok(row));
        },
      },
      service,
    );
    await s.asking.ask('вопрос');
    expect(looks).toBe(2);
    expect(s.asking.failure.value).toBeNull();
    expect(opened(s)?.id).toBe(1);
  });

  it('a new question gets a new number, and the number of the unanswered one is dropped', async () => {
    const service = new StandIn();
    const s = await notFound(service, {
      bySubmission: () => Promise.resolve(refused(404, 'not-found', 'нет')),
    });
    expect(s.pending.held?.number).toBe(numberOfSend(1));
    await s.asking.ask('другой вопрос');
    expect(s.pending.saved.at(-1)?.number).toBe(numberOfSend(2));
    expect(s.asking.canRepeat.value).toBe(true);
  });
});

describe('errors of the service, told as they are', () => {
  it('gives a 504 ai-timeout the button and the same number', async () => {
    const service = new StandIn();
    let tries = 0;
    const s = setup(
      {
        ask: (text, number) => {
          service.sent.push(number);
          tries += 1;
          return tries === 1
            ? Promise.resolve(refused(504, 'ai-timeout', 'ИИ не успел ответить, попробуйте ещё раз'))
            : Promise.resolve(ok(service.write(number, text)));
        },
      },
      service,
    );
    await s.asking.ask('вопрос');
    expect(s.asking.failure.value).toEqual({
      reason: 'service',
      message: 'ИИ не успел ответить, попробуйте ещё раз',
    });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1) });
    await s.asking.repeat();
    expect(service.sent).toEqual([numberOfSend(1), numberOfSend(1)]);
    expect(opened(s)?.id).toBe(1);
    expect(s.asking.canRepeat.value).toBe(false);
  });

  it('brings «Повторить» of a suggested question back over the answer it came from', async () => {
    const service = new StandIn();
    let tries = 0;
    const s = setup(
      {
        askNext: (id, n, number) => {
          service.sent.push(number);
          tries += 1;
          return tries === 1
            ? Promise.resolve(refused(504, 'ai-timeout', 'ИИ не успел'))
            : Promise.resolve(ok(service.write(number, `next ${String(id)}.${String(n)}`)));
        },
      },
      service,
    );
    await s.asking.ask('вопрос');
    s.asking.openAnswer();
    await s.asking.askNext(2);
    expect(opened(s)?.id).toBe(1);
    expect(s.asking.canRepeat.value).toBe(true);
    await s.asking.repeat();
    expect(service.sent).toEqual([numberOfSend(1), numberOfSend(2), numberOfSend(2)]);
    expect(opened(s)?.question).toBe('next 1.2');
  });
});
