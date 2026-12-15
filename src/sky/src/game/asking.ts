// Asking (task T22; use cases 1 and 2; spec F001, «Поведение»). One question at a time: while the AI
// answers, the field is busy but the sky stays alive. The answer lays a constellation on the sky and the
// camera comes to it. Every send has a number of its own (spec F001, clarification 18). When the connection
// is lost or the page reloaded before the answer came, the answer is looked for by that number
// (`findAnswer`); not found in time, «Повторить» sends the same number again. The same question asked twice
// is two constellations: the service makes two (B001, clarification 6), and each has its own number.

import { signal, type ReadonlySignal } from '@preact/signals-core';
import type { AnsweredQuestion, QuestionId, SkySnapshot } from './model';
import { findAnswer, type PendingQuestion, type PendingStore, type Sent } from './pending';
import type { AtlasApi, Clock, Entropy } from './ports';
import type { Failure } from './result';
import { uuidV4 } from './submission';
import { UnsavedRoutes } from './unsavedRoutes';

/** The service is still writing this very send: look for it by its number. */
const IN_PROGRESS = 'question-in-progress';
/** The AI did not answer in time: nothing was written, the same send may go again. */
const AI_TIMEOUT = 'ai-timeout';
/** Bytes of a UUID. */
const UUID_BYTES = 16;

/** The service, or a gateway before it, failed (5xx): what became of the request is not known. */
const serverFailed = (error: Failure): boolean => error.status !== undefined && error.status >= 500;

/** Why there is no answer, in the game's words: the UI turns it into text for the author. */
export type AskFailure =
  /** The service answered with an error (the AI did not answer, the question was refused): its own text. */
  | { readonly reason: 'service'; readonly message: string }
  /** The question left, but no answer was found in time: «ответ не найден». */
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
  private readonly again = signal(false);
  /** The answer that was read when a suggested question of it was asked: it comes back if that fails. */
  private readBefore: AnsweredQuestion | null = null;
  /** The send that has no outcome yet, with its number: «Повторить» sends it again. */
  private held: PendingQuestion | null = null;
  /** The last answer shown that is not on the sky yet: the sky could not be read after it. */
  private unlaid: AnsweredQuestion | null = null;
  /** The answers of this page the service did not keep, drawn from their routes. */
  private readonly unsaved: UnsavedRoutes;

  /** The field of the question is on the screen. */
  readonly fieldOpen: ReadonlySignal<boolean> = this.open;
  /** A question is out and its answer awaited: the field is busy. */
  readonly busy: ReadonlySignal<boolean> = this.working;
  /** The answer being read; `null` when no answer window is open. */
  readonly answer: ReadonlySignal<AnsweredQuestion | null> = this.reply;
  readonly failure: ReadonlySignal<AskFailure | null> = this.trouble;
  /** What the author has typed and not yet sent; it survives a failed question. */
  readonly draft: ReadonlySignal<string> = this.typed;
  /** The failure shown can be answered with «Повторить»: the same send goes again with the same number. */
  readonly canRepeat: ReadonlySignal<boolean> = this.again;

  constructor(
    private readonly api: AtlasApi,
    private readonly clock: Clock,
    private readonly pending: PendingStore,
    private readonly sky: Constellations,
    private readonly entropy: Entropy,
  ) {
    this.unsaved = new UnsavedRoutes(api);
  }

  /**
   * The sky is on the screen. On an empty sky the field is open at once (clarification 6); a question the
   * page was reloaded on is looked for by its number.
   */
  async start(sky: SkySnapshot): Promise<void> {
    if (sky.constellations.length === 0) this.open.value = true;
    const waiting = this.pending.load();
    if (waiting === null) return;
    this.begin(null);
    this.held = waiting;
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
    await this.send({ kind: 'own', text: question }, null);
  }

  /**
   * Ask suggested question `n` of the answer being read. The service knows no next question of an answer
   * it did not keep (a dry run, BUG-009): that one goes as a question of its own, and is kept so before it
   * leaves, so a «Повторить» after a reload sends the same.
   */
  async askNext(n: 1 | 2 | 3): Promise<void> {
    const from = this.reply.value;
    const text = from?.next[n - 1];
    if (from === null || text === undefined || this.working.value) return;
    // The sky could not be read after this answer, so whether the service kept it is not known yet.
    if (from === this.unlaid) {
      this.begin(from);
      const failed = await this.lay(from);
      if (failed !== null) {
        this.fail({ reason: 'service', message: failed.message }, false);
        return;
      }
    }
    const sent: Sent = this.unsaved.holds(from) ? { kind: 'own', text } : { kind: 'next', from: from.id, n };
    await this.send(sent, from);
  }

  /**
   * «Повторить»: the same send goes again with the same number, and the search for it gets a new window.
   * If the service has it written it gives it back without the AI; if it is still being written, the sky
   * looks for it by the number.
   */
  async repeat(): Promise<void> {
    const held = this.held;
    if (held === null || !this.again.value || this.working.value) return;
    this.begin(held.sent.kind === 'next' ? this.reply.value : null);
    await this.post({ ...held, sentAt: this.clock.now() });
  }

  /** A question is on its way; `read` — the answer it was suggested by, to come back if it fails. */
  private begin(read: AnsweredQuestion | null): void {
    this.readBefore = read;
    this.working.value = true;
    this.again.value = false;
    this.trouble.value = null;
    this.reply.value = null;
  }

  /** A new send: always a new number, even for the text just asked. */
  private async send(sent: Sent, read: AnsweredQuestion | null): Promise<void> {
    this.begin(read);
    const number = uuidV4(this.entropy.bytes(UUID_BYTES));
    await this.post({ number, sent, sentAt: this.clock.now() });
  }

  private async post(waiting: PendingQuestion): Promise<void> {
    this.held = waiting;
    this.pending.save(waiting);
    const { sent, number } = waiting;
    const result =
      sent.kind === 'own'
        ? await this.api.ask(sent.text, number)
        : await this.api.askNext(sent.from, sent.n, number);
    if (result.ok) await this.finish(result.value);
    else await this.answeredWithError(waiting, result.error);
  }

  /**
   * What an error of the call means. No connection, or a reply that could not be read: the question may have
   * been written, it is looked for by its number; so when the service says it is writing this very send. A
   * failure of the service (5xx) may have come after the question was written: «Повторить» sends it again
   * with the same number. A 4xx is final, and so is the number's end: 422 means the number was used for
   * another send, and it is never used again.
   */
  private async answeredWithError(waiting: PendingQuestion, error: Failure): Promise<void> {
    if (error.status === undefined || error.code === IN_PROGRESS) await this.recover(waiting);
    // A 5xx (504 `ai-timeout` among them) tells nothing of whether the question was written: the number
    // stays for «Повторить». A 4xx is final (clarification 18; the backend's answer to TD-40, TD-43).
    else
      this.fail(
        { reason: 'service', message: error.message },
        error.code === AI_TIMEOUT || serverFailed(error),
      );
  }

  private async recover(waiting: PendingQuestion): Promise<void> {
    const found = await findAnswer(this.api, this.clock, waiting);
    // A send an older page kept is only looked for: whether it went dry cannot be told.
    const resendable = waiting.seekOnly !== true;
    if (found === null) this.fail({ reason: 'lost' }, resendable);
    else if (found.ok) await this.finish(found.value);
    // A failure of the service itself (5xx) tells nothing of whether the send was written: the number stays
    // for «Повторить» (clarification 18, TD-40). Any other error of the search is about the number: final.
    else
      this.fail({ reason: 'service', message: found.error.message }, resendable && serverFailed(found.error));
  }

  private forget(): void {
    this.held = null;
    this.pending.clear();
  }

  private async finish(answer: AnsweredQuestion): Promise<void> {
    // The whole sky is read again: the stars of the new route come with their kinds and areas, and the
    // sky decides where each lies. If it cannot be read, the answer is still shown; the route lies on the
    // sky after the next reload. The note of the question is kept until then: a reload while the sky is
    // read finds the answer again.
    await this.lay(answer);
    this.forget();
    this.typed.value = '';
    this.open.value = false;
    this.working.value = false;
    this.readBefore = null;
    this.reply.value = answer;
  }

  /**
   * Read the sky and lay `answer` on it; an answer the service did not keep (a dry run) is drawn from its
   * own route (BUG-017). The failure when the sky cannot be read: the answer then waits to be laid, as
   * whether it was kept decides how its suggested questions are sent.
   */
  private async lay(answer: AnsweredQuestion): Promise<Failure | null> {
    const sky = await this.api.sky();
    if (!sky.ok) {
      this.unlaid = answer;
      return sky.error;
    }
    if (this.unlaid === answer) this.unlaid = null;
    const laid = await this.unsaved.onto(sky.value, answer);
    this.sky.layRoute(laid.sky, laid.questionId);
    return null;
  }

  /**
   * The question is over without an answer: a failure of the service is told in its own words. A suggested
   * question fails over the answer it came from, which comes back to be read and asked from again; the
   * author's own question fails in the field, with the text kept. `repeatable`: the send keeps its number
   * and «Повторить» sends it again; otherwise the number is forgotten.
   */
  private fail(failure: AskFailure, repeatable: boolean): void {
    if (!repeatable) this.forget();
    this.again.value = repeatable;
    this.trouble.value = failure;
    this.working.value = false;
    this.reply.value = this.readBefore;
    this.open.value = this.readBefore === null;
    this.readBefore = null;
  }
}
