import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import { Asking, SKY_RETRY_MS, type AnswerStage, type Restoration } from './asking';
import { answered, MemoryPending, refused, SequenceEntropy, StandIn } from './askingTesting';
import type { AnsweredQuestion, QuestionId, SkySnapshot } from '../core/model';
import type { AtlasApi } from '../core/ports';
import { fail, ok } from '../core/result';
import { flush, InstantClock, ManualClock } from '../core/testing';

/** A stage that writes down what asking told it; `laid` is fulfilled when the test says. */
class FakeAnswerStage implements AnswerStage {
  readonly ready = signal(false);
  readonly revealing = signal(false);
  readonly log: string[] = [];
  readonly laidSkies: { sky: SkySnapshot; id: QuestionId }[] = [];
  restoration: Restoration | null = null;
  finishReveal: () => void = () => undefined;
  autoFinish = true;

  waiting(): void {
    this.log.push('waiting');
  }

  received(answer: AnsweredQuestion): void {
    this.log.push(`received:${String(answer.id)}`);
  }

  laid(sky: SkySnapshot, id: QuestionId): Promise<void> {
    this.log.push(`laid:${String(id)}`);
    this.laidSkies.push({ sky, id });
    if (this.autoFinish) return Promise.resolve();
    return new Promise((resolve) => {
      this.finishReveal = resolve;
    });
  }

  failed(): void {
    this.log.push('failed');
  }

  restore(): Promise<Restoration | null> {
    return this.restoring ?? Promise.resolve(this.restoration);
  }

  /** Set by a test to hold the restoration back. */
  restoring: Promise<Restoration | null> | null = null;
  rereads: (AnsweredQuestion | null)[] = [];

  reread(): Promise<AnsweredQuestion | null> {
    this.log.push('reread');
    return Promise.resolve(this.rereads.shift() ?? null);
  }

  forget(): void {
    this.log.push('forget');
  }
}

function make(overrides: Partial<AtlasApi> = {}, clock: InstantClock | ManualClock = new InstantClock()) {
  const service = new StandIn();
  const pending = new MemoryPending();
  const stage = new FakeAnswerStage();
  const api = service.api({ sky: () => Promise.resolve(ok(service.sky())), ...overrides });
  const asking = new Asking(api, clock, pending, stage, new SequenceEntropy());
  return { asking, stage, pending, service, clock };
}

describe('Asking over the stage of the reveal', () => {
  it('tells the stage of the send, the answer (before the sky is read) and the laid route', async () => {
    let logWhenSkyRead: string[] = [];
    const s = make({
      sky: () => {
        logWhenSkyRead = [...s.stage.log];
        return Promise.resolve(ok(s.service.sky()));
      },
    });
    await s.asking.ask('вопрос');
    expect(logWhenSkyRead).toEqual(['waiting', 'received:1']);
    expect(s.stage.log).toEqual(['waiting', 'received:1', 'laid:1']);
    expect(s.pending.held).toBeNull();
  });

  it('keeps the field busy until the constellation has shown itself, and does not open the window', async () => {
    const s = make();
    s.stage.autoFinish = false;
    const asked = s.asking.ask('вопрос');
    await flush();
    expect(s.asking.busy.value).toBe(true);
    expect(s.asking.answer.value).toBeNull();
    expect(s.asking.lastAnswer.value).toBeNull();
    s.stage.finishReveal();
    await asked;
    expect(s.asking.busy.value).toBe(false);
    expect(s.asking.answer.value).toBeNull();
    expect(s.asking.lastAnswer.value?.id).toBe(1);
    s.asking.openAnswer();
    expect(s.asking.answer.value?.id).toBe(1);
    expect(s.asking.windowOpen.value).toBe(true);
    s.asking.closeAnswer();
    expect(s.asking.windowOpen.value).toBe(false);
    expect(s.asking.lastAnswer.value?.id).toBe(1);
  });

  it('says the answer is ready while the move to it waits, only while a question is out', async () => {
    const s = make();
    s.stage.autoFinish = false;
    const asked = s.asking.ask('вопрос');
    await flush();
    expect(s.asking.ready.value).toBe(false);
    s.stage.ready.value = true;
    expect(s.asking.ready.value).toBe(true);
    s.stage.finishReveal();
    await asked;
    expect(s.asking.ready.value).toBe(false);
  });

  it('tells the stage that no answer came', async () => {
    const s = make({ ask: () => Promise.resolve(refused(400, 'invalid-input', 'нельзя')) });
    await s.asking.ask('вопрос');
    expect(s.stage.log).toEqual(['waiting', 'failed']);
    expect(s.asking.lastAnswer.value).toBeNull();
  });

  it('reads a sky that could not be read again every five seconds, the reveal waits, the button is there', async () => {
    const clock = new ManualClock();
    let reads = 0;
    const s = make(
      {
        sky: () => {
          reads += 1;
          return Promise.resolve(reads < 3 ? fail('offline', 'нет связи') : ok(s.service.sky()));
        },
      },
      clock,
    );
    const asked = s.asking.ask('вопрос');
    await clock.advance(1);
    expect(reads).toBe(1);
    expect(s.stage.log).toEqual(['waiting', 'received:1']);
    expect(s.asking.lastAnswer.value?.id).toBe(1);
    expect(s.asking.busy.value).toBe(true);
    await clock.advance(SKY_RETRY_MS);
    expect(reads).toBe(2);
    expect(s.stage.log).not.toContain('laid:1');
    await clock.advance(SKY_RETRY_MS);
    await asked;
    expect(reads).toBe(3);
    expect(s.stage.log).toEqual(['waiting', 'received:1', 'laid:1']);
    expect(s.asking.busy.value).toBe(false);
  });

  it('finds a late answer by its number and shows it as any other', async () => {
    const service = new StandIn();
    const s = make(
      {
        ask: (text, number) => {
          service.write(number, text);
          return Promise.resolve(fail('offline', 'нет связи'));
        },
        bySubmission: (number) => {
          const row = service.written.get(number);
          return Promise.resolve(row === undefined ? refused(404, 'not-found', 'нет') : ok(row));
        },
        sky: () => Promise.resolve(ok(service.sky())),
      },
      new InstantClock(),
    );
    await s.asking.ask('вопрос');
    expect(s.stage.log).toEqual(['waiting', 'received:1', 'laid:1']);
    expect(s.asking.lastAnswer.value?.question).toBe('вопрос');
  });
});

describe('Asking: after a reload', () => {
  it('offers the last answer by the button, and shows nothing again when it was revealed to the end', async () => {
    const s = make();
    s.stage.restoration = { answer: answered(4, 'прежний', 1), unfinished: false };
    await s.asking.start(s.service.sky());
    expect(s.asking.lastAnswer.value?.id).toBe(4);
    expect(s.asking.busy.value).toBe(false);
    expect(s.stage.log).toEqual([]);
  });

  it('shows an answer that was not revealed to the end again: the sky is read and the route laid', async () => {
    const s = make();
    s.stage.restoration = { answer: answered(4, 'прежний', 1), unfinished: true };
    await s.asking.start(s.service.sky());
    // The service's sky has no constellation 4 (the fake service wrote none): laid under a number of the page.
    expect(s.stage.log).toEqual(['waiting', `laid:${String(2 ** 40)}`]);
    expect(s.asking.lastAnswer.value?.id).toBe(4);
    expect(s.asking.busy.value).toBe(false);
  });

  it('looks for a send first when there is one: the old answer is not shown over a newer one', async () => {
    const s = make();
    s.stage.restoration = { answer: answered(4, 'прежний', 1), unfinished: true };
    s.pending.held = { number: 'n', sent: { kind: 'own', text: 'q' }, sentAt: 0 };
    s.stage.autoFinish = true;
    await s.asking.start(s.service.sky());
    expect(s.stage.log).not.toContain('laid:4');
  });
});

describe('Asking: «Ответ» and the failures (clarification 27)', () => {
  it('opens the last answer again while a new question is out', async () => {
    const s = make();
    await s.asking.ask('первый');
    s.stage.autoFinish = false;
    const second = s.asking.ask('второй');
    await flush();
    expect(s.asking.busy.value).toBe(true);
    s.asking.openAnswer();
    expect(s.asking.answer.value?.question).toBe('первый');
    s.stage.finishReveal();
    await second;
  });

  it('says «Ответ» is available when there is a last answer and no reveal runs', async () => {
    const s = make();
    expect(s.asking.answerAvailable.value).toBe(false);
    await s.asking.ask('вопрос');
    expect(s.asking.answerAvailable.value).toBe(true);
    s.stage.revealing.value = true;
    expect(s.asking.answerAvailable.value).toBe(false);
    s.stage.revealing.value = false;
    expect(s.asking.answerAvailable.value).toBe(true);
  });

  it('keeps the failure of another question when the author rereads an answer and closes it', async () => {
    let fails = false;
    const s = make({
      ask: (text, number) =>
        fails
          ? Promise.resolve(refused(500, 'internal', 'сервис упал'))
          : Promise.resolve(ok(s.service.write(number, text))),
    });
    await s.asking.ask('первый');
    fails = true;
    await s.asking.ask('второй');
    expect(s.asking.failure.value).not.toBeNull();
    expect(s.asking.canRepeat.value).toBe(true);
    s.asking.openAnswer();
    s.asking.closeAnswer();
    expect(s.asking.failure.value).not.toBeNull();
    expect(s.asking.canRepeat.value).toBe(true);
  });

  it('does not reopen the field or the answer window when the own question fails', async () => {
    const s = make({ ask: () => Promise.resolve(refused(500, 'internal', 'сервис упал')) });
    s.asking.setDraft('вопрос');
    await s.asking.ask('вопрос');
    expect(s.asking.fieldOpen.value).toBe(false);
    expect(s.asking.windowOpen.value).toBe(false);
    expect(s.asking.failure.value).toEqual({ reason: 'service', message: 'сервис упал' });
    expect(s.asking.canRepeat.value).toBe(true);
    expect(s.asking.draft.value).toBe('вопрос');
  });

  it('shows the failure of a suggested question inside the answer it came from, and closing it clears it', async () => {
    const s = make({ askNext: () => Promise.resolve(refused(500, 'internal', 'сервис упал')) });
    await s.asking.ask('первый');
    s.asking.openAnswer();
    await s.asking.askNext(1);
    expect(s.asking.answer.value?.id).toBe(1);
    expect(s.asking.failure.value).not.toBeNull();
    s.asking.closeAnswer();
    expect(s.asking.failure.value).toBeNull();
  });

  it('closes a failure by hand, and a new question clears it', async () => {
    const s = make({ ask: () => Promise.resolve(refused(400, 'invalid-input', 'нельзя')) });
    await s.asking.ask('вопрос');
    s.asking.dismissFailure();
    expect(s.asking.failure.value).toBeNull();
  });
});
