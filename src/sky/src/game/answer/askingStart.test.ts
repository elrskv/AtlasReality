import { signal } from '@preact/signals-core';
import { describe, expect, it } from 'vitest';
import type { Clock } from '../core/ports';
import { Asking, SKY_RETRY_MS, type AnswerStage, type Restoration } from './asking';
import { answered, MemoryPending, SequenceEntropy, StandIn } from './askingTesting';
import type { AnsweredQuestion, QuestionId, SkySnapshot } from '../core/model';
import { ok } from '../core/result';
import { flush, InstantClock, ManualClock } from '../core/testing';

/** A stage that writes down what asking told it; the restoration and the rereads are the test's. */
class Stage implements AnswerStage {
  readonly ready = signal(false);
  readonly revealing = signal(false);
  readonly log: string[] = [];
  restoration: Restoration | null = null;
  holdRestore: Promise<void> = Promise.resolve();
  rereads: (AnsweredQuestion | null)[] = [];

  waiting(): void {
    this.log.push('waiting');
  }

  received(answer: AnsweredQuestion): void {
    this.log.push(`received:${String(answer.id)}`);
  }

  laid(_sky: SkySnapshot, id: QuestionId): Promise<void> {
    this.log.push(`laid:${String(id)}`);
    return Promise.resolve();
  }

  failed(): void {
    this.log.push('failed');
  }

  async restore(): Promise<Restoration | null> {
    await this.holdRestore;
    return this.restoration;
  }

  reread(): Promise<AnsweredQuestion | null> {
    this.log.push('reread');
    return Promise.resolve(this.rereads.shift() ?? null);
  }

  forget(): void {
    this.log.push('forget');
  }
}

function make<C extends Clock>(clock: C) {
  const service = new StandIn();
  const pending = new MemoryPending();
  const stage = new Stage();
  const api = service.api({ sky: () => Promise.resolve(ok(service.sky())) });
  const asking = new Asking(api, clock, pending, stage, new SequenceEntropy());
  return { asking, stage, pending, service, clock };
}

const OLD = answered(4, 'прежний', 1);

describe('Asking.start: the answer that could not be read back (finding 3b)', () => {
  it('asks again every few seconds, and the button shows when the answer is there', async () => {
    const s = make(new ManualClock());
    s.stage.restoration = { answer: null, unfinished: false };
    s.stage.rereads = [null, OLD];
    await s.asking.start(s.service.sky());
    await flush();
    expect(s.asking.lastAnswer.value).toBeNull();
    await s.clock.advance(SKY_RETRY_MS);
    expect(s.asking.lastAnswer.value?.id).toBe(4);
  });

  it('shows an unfinished answer once it is read again, not never', async () => {
    const s = make(new ManualClock());
    s.stage.restoration = { answer: null, unfinished: true };
    s.stage.rereads = [null, OLD];
    const started = s.asking.start(s.service.sky());
    await flush();
    expect(s.stage.log).toEqual(['waiting', 'reread']);
    await s.clock.advance(SKY_RETRY_MS);
    await started;
    expect(s.stage.log).toContain(`laid:${String(2 ** 40)}`);
    expect(s.asking.lastAnswer.value?.id).toBe(4);
  });
});

describe('Asking.start: a send is out (findings 3a, 4)', () => {
  it('lets the restored answer go when a send was waiting', async () => {
    const s = make(new InstantClock());
    s.stage.restoration = { answer: OLD, unfinished: true };
    s.pending.held = { number: 'n', sent: { kind: 'own', text: 'q' }, sentAt: 0 };
    await s.asking.start(s.service.sky());
    expect(s.stage.log[0]).toBe('forget');
    expect(s.stage.log).not.toContain('laid:4');
  });

  it('does not let a finished answer go', async () => {
    const s = make(new InstantClock());
    s.stage.restoration = { answer: OLD, unfinished: false };
    s.pending.held = { number: 'n', sent: { kind: 'own', text: 'q' }, sentAt: 0 };
    await s.asking.start(s.service.sky());
    expect(s.stage.log).not.toContain('forget');
  });

  it('sends no question while the last answer is read back, so it cannot race with the reveal', async () => {
    const s = make(new InstantClock());
    let release: () => void = () => undefined;
    s.stage.holdRestore = new Promise<void>((resolve) => {
      release = resolve;
    });
    s.stage.restoration = { answer: OLD, unfinished: true };
    const started = s.asking.start(s.service.sky());
    await s.asking.ask('вопрос');
    expect(s.stage.log).toEqual([]);
    expect(s.pending.held).toBeNull();
    release();
    await started;
    expect(s.stage.log).toEqual(['waiting', `laid:${String(2 ** 40)}`]);
    await s.asking.ask('вопрос');
    expect(s.stage.log).toContain('received:1');
  });
});
