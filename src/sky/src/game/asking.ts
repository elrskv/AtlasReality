// Asking (task T22; use cases 1 and 2; spec F001, «Поведение»). One question at a time: while the AI
// answers, the field is busy but the sky stays alive. The answer lays a constellation on the sky and the
// camera comes to it. When the connection is lost or the page reloaded before the answer came, the answer
// is looked for in the list of asked questions (`findAnswer`, task T23). The same question asked twice is
// two constellations: the service makes two (B001, clarification 6).

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { AnsweredQuestion, QuestionId, SkySnapshot } from './model';
import { findAnswer, type PendingQuestion, type PendingStore } from './pending';
import type { AtlasApi, Clock } from './ports';
import { isAiFailure, isRefusal, type Failure, type Result } from './result';

/** Why there is no answer, in the game's words: the UI turns it into text for the author. */
export type AskFailure =
  /** The service answered with an error (the AI did not answer, the question was refused): its own text. */
  | { readonly reason: 'service'; readonly message: string }
  /** The question did not leave: there is no connection to the atlas. */
  | { readonly reason: 'not-sent' }
  /** The question left, but no answer was found in four minutes. */
  | { readonly reason: 'lost' };

/** What asking needs from the sky: to put an answered route on it. */
export interface Constellations {
  layRoute(sky: SkySnapshot, questionId: QuestionId): void;
}

export class Asking {
  private readonly open = signal(false);
  private readonly working = signal(false);
  private readonly reply = signal<AnsweredQuestion | null>(null);
  private readonly trouble = signal<AskFailure | null>(null);
  private readonly typed = signal('');
  /** The answer that was read when a suggested question of it was asked: it comes back if that fails. */
  private readBefore: AnsweredQuestion | null = null;

  /** The field of the question is on the screen. */
  readonly fieldOpen: ReadonlySignal<boolean> = this.open;
  /** A question is out and its answer awaited: the field is busy. */
  readonly busy: ReadonlySignal<boolean> = this.working;
  /** The answer being read; `null` when no answer window is open. */
  readonly answer: ReadonlySignal<AnsweredQuestion | null> = this.reply;
  readonly failure: ReadonlySignal<AskFailure | null> = this.trouble;
  /** What the author has typed and not yet sent; it survives a failed question. */
  readonly draft: ReadonlySignal<string> = this.typed;

  constructor(
    private readonly api: AtlasApi,
    private readonly clock: Clock,
    private readonly pending: PendingStore,
    private readonly sky: Constellations,
  ) {}

  /**
   * The sky is on the screen. On an empty sky the field is open at once (clarification 6); a question the
   * page was reloaded on is looked for.
   */
  async start(sky: SkySnapshot): Promise<void> {
    if (sky.constellations.length === 0) this.open.value = true;
    const waiting = this.pending.load();
    if (waiting === null) return;
    this.begin(null);
    await this.recover(waiting);
  }

  openField(): void {
    this.open.value = true;
  }

  closeField(): void {
    this.open.value = false;
    // The failure was told in the field; a field opened again starts clean.
    this.trouble.value = null;
  }

  setDraft(text: string): void {
    this.typed.value = text;
  }

  closeAnswer(): void {
    this.reply.value = null;
    // A failure told over the answer goes with it.
    this.trouble.value = null;
  }

  dismissFailure(): void {
    this.trouble.value = null;
  }

  /** Ask a question of the author's own. */
  async ask(text: string): Promise<void> {
    const question = text.trim();
    if (question === '' || this.working.value) return;
    await this.send('own', question, () => this.api.ask(question));
  }

  /** Ask suggested question `n` of the answer being read. */
  async askNext(n: 1 | 2 | 3): Promise<void> {
    const from = this.reply.value;
    const suggestion = from?.next[n - 1];
    if (from === null || suggestion === undefined || this.working.value) return;
    await this.send('next', suggestion, () => this.api.askNext(from.id, n));
  }

  /** A question is on its way; `read` — the answer it was suggested by, to come back if it fails. */
  private begin(read: AnsweredQuestion | null): void {
    this.readBefore = read;
    this.working.value = true;
    this.trouble.value = null;
    this.reply.value = null;
  }

  private async send(
    kind: PendingQuestion['kind'],
    text: string,
    call: () => Promise<Result<AnsweredQuestion>>,
  ): Promise<void> {
    this.begin(kind === 'next' ? this.reply.value : null);
    // The newest question before this one, by the service's clock: the answer is the first newer.
    const newest = await this.api.questions(1, 1);
    if (!newest.ok) {
      this.fail(newest.error, 'not-sent');
      return;
    }
    const waiting: PendingQuestion = { kind, text, since: newest.value[0]?.askedAt ?? null };
    this.pending.save(waiting);
    const result = await call();
    if (result.ok) await this.finish(result.value);
    // Only a refusal or a failure of the AI is final: nothing was written. An answer that could not be
    // read, or a crash of the service, may come after the question was written: it is looked for.
    else if (isRefusal(result.error) || isAiFailure(result.error)) this.fail(result.error, 'not-sent');
    else await this.recover(waiting);
  }

  private async recover(waiting: PendingQuestion): Promise<void> {
    const found = await findAnswer(this.api, this.clock, waiting);
    if (found?.ok === true) await this.finish(found.value);
    else this.fail(null, 'lost');
  }

  private async finish(answer: AnsweredQuestion): Promise<void> {
    // The whole sky is read again: the stars of the new route come with their kinds and areas, and the
    // sky decides where each lies. If it cannot be read, the answer is still shown; the route lies on the
    // sky after the next reload. The note of the question is kept until then: a reload while the sky is
    // read finds the answer again.
    const sky = await this.api.sky();
    this.pending.clear();
    if (sky.ok) this.sky.layRoute(sky.value, answer.id);
    this.typed.value = '';
    this.open.value = false;
    this.working.value = false;
    this.readBefore = null;
    this.reply.value = answer;
  }

  /**
   * The question is over without an answer: a failure of the service is told in its own words. A suggested
   * question fails over the answer it came from, which comes back to be read and asked from again; the
   * author's own question fails in the field, with the text kept.
   */
  private fail(error: Failure | null, otherwise: 'not-sent' | 'lost'): void {
    this.pending.clear();
    this.trouble.value =
      error?.kind === 'service' ? { reason: 'service', message: error.message } : { reason: otherwise };
    this.working.value = false;
    this.reply.value = this.readBefore;
    this.open.value = this.readBefore === null;
    this.readBefore = null;
  }
}
