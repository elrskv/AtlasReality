// Asking (task T22; use cases 1 and 2; spec F001, «Поведение»). One question at a time: while the AI
// answers, the field is busy but the sky stays alive. The answer lays a constellation on the sky and the
// camera comes to it. Every send has a number of its own (spec F001, clarification 18). When the connection
// is lost or the page reloaded before the answer came, the answer is looked for by that number
// (`findAnswer`); not found in time, «Повторить» sends the same number again. The same question asked twice
// is two constellations: the service makes two (B001, clarification 6), and each has its own number.

import { computed, signal, type ReadonlySignal } from '@preact/signals-core';
import type { AnsweredQuestion, QuestionId, SkySnapshot } from '../core/model';
import { findAfterFailure, findAnswer, type PendingQuestion, type PendingStore, type Sent } from './pending';
import type { AtlasApi, Clock, Entropy } from '../core/ports';
import type { Failure } from '../core/result';
import { uuidV4 } from './submission';
import { UnsavedRoutes, type Laid } from './unsavedRoutes';

/** The service is still writing this very send: look for it by its number. */
const IN_PROGRESS = 'question-in-progress';
const MISMATCH = 'submission-mismatch';
/** Bytes of a UUID. */
const UUID_BYTES = 16;
/** A sky that could not be read after an answer is read again after this long (as on the loading screen). */
export const SKY_RETRY_MS = 5_000;

/** The service, or a gateway before it, failed (5xx): what became of the request is not known. */
const serverFailed = (error: Failure): boolean => error.status !== undefined && error.status >= 500;

/** Why there is no answer, in the game's words: the UI turns it into text for the author. */
export type AskFailure =
  /** The service answered with an error (the AI did not answer, the question was refused): its own text. */
  | { readonly reason: 'service'; readonly message: string }
  /** The question left, but no answer was found in time: «ответ не найден». */
  | { readonly reason: 'lost' };

/** What a page that was reloaded finds of the last answer. */
export interface Restoration {
  /** The answer; `null` when the service could not give it now: `reread` asks again, the button waits for it. */
  readonly answer: AnsweredQuestion | null;
  /** The reveal was not shown to the end: it begins again with `laid`. */
  readonly unfinished: boolean;
}

/**
 * What asking needs from the answer reveal (F001 1.4, clarification 27): it is told every step of a send and
 * the stage plays the rest. `laid` is fulfilled when the constellation has shown itself.
 */
export interface AnswerStage {
  /** The answer has come but the move to it waits for a flight or a card. */
  readonly ready: ReadonlySignal<boolean>;
  /** The constellation is showing itself (gather, parting, approach): only a skip acts. */
  readonly revealing: ReadonlySignal<boolean>;
  /** A question went out. */
  waiting(): void;
  /** The answer came (also a late one): the record of it is kept before the sky is read. */
  received(answer: AnsweredQuestion): void;
  /** The sky was read and has the constellation `questionId` of the answer received. */
  laid(sky: SkySnapshot, questionId: QuestionId): Promise<void>;
  /** There is no answer. */
  failed(): void;
  /** A page that was reloaded: the last answer of the record, `null` when there is none. */
  restore(sky: SkySnapshot): Promise<Restoration | null>;
  /** The answer of a restoration that had none: asked again; `null` when it is not there yet. */
  reread(): Promise<AnsweredQuestion | null>;
  /** The answer restored will not be shown now (a question was out when the page came): what it held is let go. */
  forget(): void;
}

export class Asking {
  private readonly open = signal(false);
  private readonly working = signal(false);
  private readonly reply = signal<AnsweredQuestion | null>(null);
  /** The last answer received and revealed (or only received, when the sky cannot be read): the button opens it. */
  private readonly newest = signal<AnsweredQuestion | null>(null);
  private readonly trouble = signal<AskFailure | null>(null);
  private readonly typed = signal('');
  private readonly again = signal(false);
  /** The answer that was read when a suggested question of it was asked: it comes back if that fails. */
  private readBefore: AnsweredQuestion | null = null;
  /** The answer the failure shown belongs to (a suggested question failed over it); `null` — the field's own. */
  private readonly failedOver = signal<AnsweredQuestion | null>(null);
  /** The send that has no outcome yet, with its number: «Повторить» sends it again. */
  private held: PendingQuestion | null = null;
  /** The last answer is being read back (`start`): no question leaves until it is done. */
  private starting = false;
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
  /** The last answer, as the button «Ответ» offers it; `null` before the first and while none is kept. */
  readonly lastAnswer: ReadonlySignal<AnsweredQuestion | null> = this.newest;
  /** The window of the answer is on the screen. */
  readonly windowOpen: ReadonlySignal<boolean> = computed(() => this.reply.value !== null);
  /** «Ответ готов»: the answer has come and the move to it waits. */
  readonly ready: ReadonlySignal<boolean>;
  /** «Ответ» can be pressed: there is a last answer and no reveal is running (clarification 27). */
  readonly answerAvailable: ReadonlySignal<boolean>;
  /** The failure shown is of a suggested question of the answer that is open: it stands inside that answer. */
  readonly failureOfAnswer: ReadonlySignal<boolean> = computed(
    () =>
      this.trouble.value !== null &&
      this.failedOver.value !== null &&
      this.failedOver.value === this.reply.value,
  );

  constructor(
    private readonly api: AtlasApi,
    private readonly clock: Clock,
    private readonly pending: PendingStore,
    private readonly stage: AnswerStage,
    private readonly entropy: Entropy,
  ) {
    this.unsaved = new UnsavedRoutes(api);
    const { ready, revealing } = stage;
    this.ready = computed(() => this.working.value && ready.value);
    this.answerAvailable = computed(() => this.newest.value !== null && !revealing.value);
  }

  /**
   * The sky is on the screen. On an empty sky the field is open at once (clarification 6); the last answer
   * of the tab comes back as the button, and one not shown to the end is shown again; a question the page
   * was reloaded on is looked for by its number.
   */
  async start(sky: SkySnapshot): Promise<void> {
    if (sky.constellations.length === 0) this.open.value = true;
    // No question leaves while the last answer is being read back: it would race with the recovery below.
    this.starting = true;
    let back: Restoration | null;
    try {
      back = await this.stage.restore(sky);
    } finally {
      this.starting = false;
    }
    const waiting = this.pending.load();
    const unfinished = back?.unfinished === true;
    // A question out (a send was waiting, or one went out meanwhile) is the newer: the old reveal is let go.
    if ((waiting !== null || this.working.value) && unfinished) this.stage.forget();
    const known = back?.answer ?? null;
    const showsItself = unfinished && waiting === null && !this.working.value;
    if (known !== null) this.newest.value = known;
    else if (back !== null && !showsItself) void this.rereadForButton();
    if (this.working.value) return;
    if (waiting !== null) {
      this.begin(null);
      this.held = waiting;
      await this.recover(waiting);
    } else if (back !== null && unfinished) {
      this.begin(null);
      await this.reveal(known ?? (await this.rereadAnswer()));
    }
  }

  /** The answer of a restoration the service could not give: asked every few seconds until it is there. */
  private async rereadAnswer(): Promise<AnsweredQuestion> {
    for (;;) {
      const answer = await this.stage.reread();
      if (answer !== null) return answer;
      await this.clock.wait(SKY_RETRY_MS);
    }
  }

  /** The button of an answer that had to be read again: it shows when the answer is there, unless a newer one is. */
  private async rereadForButton(): Promise<void> {
    const answer = await this.rereadAnswer();
    if (this.newest.value === null) this.newest.value = answer;
  }

  /**
   * The button «Ответ»: the window of the last answer opens, never by itself. It opens while a new question is
   * out too; only a reveal in progress shuts it, and that is the input gate's business, not asking's.
   */
  openAnswer(): void {
    if (this.newest.value !== null) this.reply.value = this.newest.value;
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
    // A failure told over this answer (of its suggested question) goes with it; another question's stays.
    if (this.failureOfAnswer.value) this.trouble.value = null;
    this.reply.value = null;
  }

  dismissFailure(): void {
    this.trouble.value = null;
  }

  /** Ask a question of the author's own. */
  async ask(text: string): Promise<void> {
    const question = text.trim();
    if (question === '' || this.working.value || this.starting) return;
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
    if (from === null || text === undefined || this.working.value || this.starting) return;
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
    if (held === null || !this.again.value || this.working.value || this.starting) return;
    this.begin(held.sent.kind === 'next' ? this.reply.value : null);
    // A new send: the mark of the earlier 5xx does not go with it.
    await this.post({ number: held.number, sent: held.sent, sentAt: this.clock.now() });
  }

  /** A question is on its way; `read` — the answer it was suggested by, to come back if it fails. */
  private begin(read: AnsweredQuestion | null): void {
    this.readBefore = read;
    this.working.value = true;
    this.again.value = false;
    this.trouble.value = null;
    this.reply.value = null;
    this.stage.waiting();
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
   * failure of the service (5xx, `ai-timeout` among them) may have come after the question was written:
   * «Повторить» sends it again with the same number (clarification 18, §163). A 4xx is final, and so is the
   * number's end: 422 means the number was used for another send, and it is never used again.
   */
  private async answeredWithError(waiting: PendingQuestion, error: Failure): Promise<void> {
    if (error.status === undefined || error.code === IN_PROGRESS) await this.recover(waiting);
    else {
      if (serverFailed(error)) this.noteFailed(waiting);
      this.fail({ reason: 'service', message: error.message }, serverFailed(error));
    }
  }

  /** The send ended in a 5xx: the note says so, so that a reload looks for the number once (clarification 18). */
  private noteFailed(waiting: PendingQuestion): void {
    if (waiting.seekOnly === true) return;
    const noted: PendingQuestion = { ...waiting, failed: true };
    this.held = noted;
    this.pending.save(noted);
  }

  private async recover(waiting: PendingQuestion): Promise<void> {
    const found =
      waiting.failed === true
        ? await findAfterFailure(this.api, this.clock, waiting)
        : await findAnswer(this.api, this.clock, waiting);
    // A send an older page kept is only looked for: whether it went dry cannot be told.
    const resendable = waiting.seekOnly !== true;
    if (found === null) this.fail({ reason: 'lost' }, resendable);
    else if (found.ok) await this.finish(found.value);
    // A failure of the service itself (5xx) tells nothing of whether the send was written: the number stays
    // for «Повторить» (clarification 18, TD-40). Any other error of the search is about the number: final.
    else {
      const again = resendable && serverFailed(found.error);
      if (again) this.noteFailed(waiting);
      // After a reload that followed a 5xx the number stays whatever the search says, except the mismatch
      // of a number used for another send (clarification 18); «Повторить» is offered only after a 5xx.
      const keep = again || (waiting.failed === true && found.error.code !== MISMATCH);
      this.fail({ reason: 'service', message: found.error.message }, again, keep);
    }
  }

  private forget(): void {
    this.held = null;
    this.pending.clear();
  }

  /**
   * The answer came. Its record is kept and the number of the send forgotten in one synchronous step, before
   * the sky is read (plan item 3): a reload from here on finds the answer by the record. The field is
   * busy until the constellation has shown itself; the window of the answer opens only by the button.
   */
  private async finish(answer: AnsweredQuestion): Promise<void> {
    this.stage.received(answer);
    this.forget();
    this.typed.value = '';
    this.open.value = false;
    this.readBefore = null;
    await this.reveal(answer);
  }

  /** The sky is read and the constellation laid, then shown by the stage; the answer is the last one at its end. */
  private async reveal(answer: AnsweredQuestion): Promise<void> {
    const laid = await this.read(answer);
    await this.stage.laid(laid.sky, laid.questionId);
    this.working.value = false;
    this.newest.value = answer;
  }

  /**
   * Read the sky the answer lies on; an answer the service did not keep (a dry run) is drawn from its own
   * route (BUG-017). A sky that cannot be read is read again every few seconds and the reveal waits; the
   * answer is offered by the button at once meanwhile.
   */
  private async read(answer: AnsweredQuestion): Promise<Laid> {
    for (;;) {
      const sky = await this.api.sky();
      if (sky.ok) return this.unsaved.onto(sky.value, answer);
      this.newest.value = answer;
      await this.clock.wait(SKY_RETRY_MS);
    }
  }

  /**
   * The question is over without an answer: a failure of the service is told in its own words. A suggested
   * question fails over the answer it came from, which comes back to be read and asked from again; the
   * author's own question fails in the field, with the text kept. `repeatable`: the send keeps its number
   * and «Повторить» sends it again; otherwise the number is forgotten, unless `keepNumber` keeps it with no
   * «Повторить» (the reload after a 5xx, clarification 18).
   */
  private fail(failure: AskFailure, repeatable: boolean, keepNumber = repeatable): void {
    if (!keepNumber) this.forget();
    this.again.value = repeatable;
    this.trouble.value = failure;
    this.working.value = false;
    this.stage.failed();
    // The failure stands in its own line; it does not reopen the field or an answer window. Only the failure
    // of a suggested question may show inside the answer it came from, which is open again as it was.
    this.failedOver.value = this.readBefore;
    if (this.readBefore !== null && this.reply.value === null) this.reply.value = this.readBefore;
    this.readBefore = null;
  }
}
