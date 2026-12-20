// F001 1.4, clarification 18, TD-43: a page reloaded after a send ended in 5xx does not wait out the window of
// the search: it looks for the number once. 200 gives the answer, 409 searches on, 404 gives «ответ не найден»
// with «Повторить», 5xx gives the service's text with «Повторить», no connection searches on (200 s from
// the reload, the fog standing), another 4xx gives the service's text with no «Повторить». The number is kept
// in every case but 200 (and 422 `submission-mismatch`).

import { describe, expect, it } from 'vitest';
import { Asking } from './asking';
import {
  answered,
  layingStage,
  MemoryPending,
  numberOfSend,
  refused,
  SequenceEntropy,
  StandIn,
} from './askingTesting';
import type { AnsweredQuestion } from '../core/model';
import { SEARCH_EVERY_MS, SEARCH_FOR_MS, type PendingQuestion } from './pending';
import type { AtlasApi } from '../core/ports';
import { fail, ok, type Result } from '../core/result';
import { InstantClock } from '../core/testing';

const NUMBER = numberOfSend(9);
const RELOAD_AT = 500_000;
const noted: PendingQuestion = {
  number: NUMBER,
  sent: { kind: 'own', text: 'вопрос' },
  sentAt: 0,
  failed: true,
};

interface Reloaded {
  readonly asking: Asking;
  readonly pending: MemoryPending;
  readonly service: StandIn;
  readonly clock: InstantClock;
  /** What the stage was told, in order: `waiting` (the fog comes), `received`, `failed` (the fog goes). */
  readonly fog: string[];
  /** Whether the field was busy at each look of the search by number. */
  readonly busyAtLook: boolean[];
  looks(): number;
}

/**
 * A reloaded page whose note says the send ended in 5xx; the service's search answers `replies` in turn (the
 * last again), and a send (`ask`) answers `onAsk`.
 */
function reloaded(replies: Result<AnsweredQuestion>[], overrides: Partial<AtlasApi> = {}): Reloaded {
  const pending = new MemoryPending();
  const service = new StandIn();
  const clock = new InstantClock();
  const fog: string[] = [];
  const busyAtLook: boolean[] = [];
  const held: { asking?: Asking } = {};
  let looks = 0;
  const base = layingStage();
  const stage = {
    ...base,
    waiting: () => fog.push('waiting'),
    received: () => fog.push('received'),
    failed: () => fog.push('failed'),
  };
  const api = service.api({
    sky: () => Promise.resolve(ok(service.sky())),
    bySubmission: () => {
      busyAtLook.push(held.asking?.busy.value ?? false);
      const reply = replies[Math.min(looks, replies.length - 1)];
      looks += 1;
      return Promise.resolve(reply ?? refused(404, 'not-found', 'нет'));
    },
    ...overrides,
  });
  const asking = new Asking(api, clock, pending, stage, new SequenceEntropy());
  held.asking = asking;
  clock.time = RELOAD_AT;
  pending.held = noted;
  return { asking, pending, service, clock, fog, busyAtLook, looks: () => looks };
}

const sky = (s: Reloaded) => s.service.sky();

describe('a reload after a send that ended in 5xx', () => {
  it('200 gives the answer at once and forgets the number', async () => {
    const s = reloaded([ok(answered(1, 'вопрос', 1))]);
    await s.asking.start(sky(s));
    expect(s.looks()).toBe(1);
    expect(s.clock.time).toBe(RELOAD_AT);
    expect(s.pending.held).toBeNull();
    expect(s.asking.busy.value).toBe(false);
    expect(s.asking.lastAnswer.value?.id).toBe(1);
    expect(s.fog).toEqual(['waiting', 'received']);
  });

  it('409 searches on as usual, the field busy and the fog standing at every look', async () => {
    const s = reloaded([refused(409, 'question-in-progress', 'пишется'), ok(answered(1, 'вопрос', 1))]);
    await s.asking.start(sky(s));
    expect(s.looks()).toBe(2);
    expect(s.busyAtLook).toEqual([true, true]);
    expect(s.clock.time).toBe(RELOAD_AT + SEARCH_EVERY_MS);
    expect(s.asking.lastAnswer.value?.id).toBe(1);
    expect(s.pending.held).toBeNull();
    expect(s.fog).toEqual(['waiting', 'received']);
  });

  it('409 for ever gives «ответ не найден» 200 seconds after the reload, not after the send', async () => {
    const s = reloaded([refused(409, 'question-in-progress', 'пишется')]);
    await s.asking.start(sky(s));
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.asking.busy.value).toBe(false);
    expect(s.clock.time - RELOAD_AT).toBeGreaterThanOrEqual(SEARCH_FOR_MS);
    expect(s.clock.time - RELOAD_AT).toBeLessThan(SEARCH_FOR_MS + SEARCH_EVERY_MS);
    expect(s.pending.held?.number).toBe(NUMBER);
    expect(s.fog).toEqual(['waiting', 'failed']);
  });

  it('404 at once gives «ответ не найден» and «Повторить», with one look and no wait', async () => {
    const s = reloaded([refused(404, 'not-found', 'нет такого')]);
    await s.asking.start(sky(s));
    expect(s.looks()).toBe(1);
    expect(s.clock.time).toBe(RELOAD_AT);
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.asking.busy.value).toBe(false);
    expect(s.pending.held?.number).toBe(NUMBER);
    expect(s.fog).toEqual(['waiting', 'failed']);
  });

  it('5xx gives the service text and «Повторить», with one look and no wait', async () => {
    const s = reloaded([refused(502, 'ai-bad-answer', 'сбой сервиса')]);
    await s.asking.start(sky(s));
    expect(s.looks()).toBe(1);
    expect(s.clock.time).toBe(RELOAD_AT);
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'сбой сервиса' });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.pending.held).toMatchObject({ number: NUMBER, failed: true });
    expect(s.fog).toEqual(['waiting', 'failed']);
  });

  it('no connection searches on, the fog standing, and then finds the answer', async () => {
    const lost = fail<AnsweredQuestion>('offline', 'нет связи');
    const s = reloaded([lost, lost, ok(answered(1, 'вопрос', 1))]);
    await s.asking.start(sky(s));
    expect(s.looks()).toBe(3);
    expect(s.busyAtLook).toEqual([true, true, true]);
    expect(s.clock.time).toBe(RELOAD_AT + 2 * SEARCH_EVERY_MS);
    expect(s.asking.lastAnswer.value?.id).toBe(1);
    expect(s.fog).toEqual(['waiting', 'received']);
  });

  it('no connection for ever ends 200 seconds after the reload', async () => {
    const s = reloaded([fail<AnsweredQuestion>('offline', 'нет связи')]);
    await s.asking.start(sky(s));
    expect(s.asking.failure.value).toEqual({ reason: 'lost' });
    expect(s.clock.time - RELOAD_AT).toBeGreaterThanOrEqual(SEARCH_FOR_MS);
    expect(s.clock.time - RELOAD_AT).toBeLessThan(SEARCH_FOR_MS + SEARCH_EVERY_MS);
    expect(s.pending.held?.number).toBe(NUMBER);
  });

  it('another 4xx gives the service text, no «Повторить», and keeps the number', async () => {
    const s = reloaded([refused(400, 'bad-request', 'так нельзя')]);
    await s.asking.start(sky(s));
    expect(s.looks()).toBe(1);
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'так нельзя' });
    expect(s.asking.canRepeat.value).toBe(false);
    expect(s.asking.busy.value).toBe(false);
    expect(s.pending.held?.number).toBe(NUMBER);
    expect(s.fog).toEqual(['waiting', 'failed']);
  });

  it('422 submission-mismatch forgets the number', async () => {
    const s = reloaded([refused(422, 'submission-mismatch', 'другая отправка')]);
    await s.asking.start(sky(s));
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'другая отправка' });
    expect(s.asking.canRepeat.value).toBe(false);
    expect(s.pending.held).toBeNull();
  });

  it('«Повторить» after it sends the same number as a new send, from now, with no mark of the 5xx', async () => {
    const s = reloaded([refused(404, 'not-found', 'нет такого')]);
    await s.asking.start(sky(s));
    s.clock.time += 7_000;
    await s.asking.repeat();
    expect(s.service.sent).toEqual([NUMBER]);
    expect(s.pending.saved.at(0)).toEqual({ number: NUMBER, sent: noted.sent, sentAt: RELOAD_AT + 7_000 });
    expect(s.pending.held).toBeNull();
  });

  it('reload, then 5xx, then «Повторить»: the send goes again from now, and a new 5xx notes it afresh', async () => {
    const s = reloaded([refused(502, 'ai-bad-answer', 'сбой сервиса')], {
      ask: () => Promise.resolve(refused(500, 'internal', 'сбой снова')),
    });
    await s.asking.start(sky(s));
    s.clock.time += 11_000;
    await s.asking.repeat();
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'сбой снова' });
    const saved = s.pending.saved;
    expect(saved.at(-2)).toEqual({ number: NUMBER, sent: noted.sent, sentAt: RELOAD_AT + 11_000 });
    expect(saved.at(-1)).toEqual({ ...saved.at(-2), failed: true });
    expect(s.pending.held?.number).toBe(NUMBER);
  });
});

describe('a send that ends in 5xx', () => {
  it('is noted as such, with its number, so that a reload does not wait', async () => {
    const s = reloaded([], { ask: () => Promise.resolve(refused(500, 'internal', 'сбой')) });
    s.pending.held = null;
    await s.asking.ask('вопрос');
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1), failed: true });
  });

  it('a 5xx of the search by number is noted too', async () => {
    const s = reloaded([refused(500, 'internal', 'сбой')], {
      ask: () => Promise.resolve(fail('offline', 'нет')),
    });
    s.pending.held = null;
    await s.asking.ask('вопрос');
    expect(s.pending.held).toMatchObject({ number: numberOfSend(1), failed: true });
  });

  it('a lost connection is not noted as 5xx', async () => {
    const s = reloaded([refused(404, 'not-found', 'нет')], {
      ask: () => Promise.resolve(fail('offline', 'нет')),
    });
    s.pending.held = null;
    await s.asking.ask('вопрос');
    expect(s.pending.held).not.toHaveProperty('failed');
  });
});
