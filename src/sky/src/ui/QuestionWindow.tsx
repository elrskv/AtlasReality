// The windows of a question (task T22; spec F001, «Поведение»): the button and the field, the waiting, the
// answer with its route, the mark and three next questions, and the failure. The sky stays alive under
// them. They read the state of `Asking` through signals and call its actions; they never call the service.
// At any time one of four things is on the screen — the waiting, the answer, the field, the button — and
// three components draw them where they belong: the answer over the sky, the field above the buttons at
// the star, the button or the waiting in the bottom corner (the dock, `question.css`).

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useCallback, useEffect, useRef } from 'preact/hooks';
import type { AskFailure } from '../game/asking';
import type { AnsweredQuestion } from '../game/model';
import { MAX_QUESTION } from '../game/pending';
import './question.css';
import { locale } from './locale';
import { useModal } from './useModal';

/** What the windows need of asking; `Asking` fits it. */
export interface QuestionModel {
  readonly fieldOpen: ReadonlySignal<boolean>;
  readonly busy: ReadonlySignal<boolean>;
  readonly answer: ReadonlySignal<AnsweredQuestion | null>;
  readonly failure: ReadonlySignal<AskFailure | null>;
  readonly draft: ReadonlySignal<string>;
  readonly canRepeat: ReadonlySignal<boolean>;
  openField(): void;
  closeField(): void;
  setDraft(text: string): void;
  closeAnswer(): void;
  dismissFailure(): void;
  ask(text: string): Promise<void>;
  askNext(n: 1 | 2 | 3): Promise<void>;
  repeat(): Promise<void>;
}

/** What is on the screen now: the waiting first, then the answer, the field, and at last the button. */
type Showing = 'waiting' | 'answer' | 'field' | 'button';

function showing(model: QuestionModel): Showing {
  if (model.busy.value) return 'waiting';
  if (model.answer.value !== null) return 'answer';
  return model.fieldOpen.value ? 'field' : 'button';
}

const failureText = (failure: AskFailure): string =>
  failure.reason === 'service' ? failure.message : locale.strings.askLost;

/** Why the last question got no answer, when it did not; «Повторить» sends the same question again. */
function FailureLine({ model }: { readonly model: QuestionModel }): JSX.Element | null {
  const failure = model.failure.value;
  if (failure === null) return null;
  return (
    <>
      <p class="question__failure" role="alert">
        {failureText(failure)}
      </p>
      {model.canRepeat.value && (
        <button
          type="button"
          class="question-button"
          onClick={() => {
            void model.repeat();
          }}
        >
          {locale.strings.askRepeat}
        </button>
      )}
    </>
  );
}

function Field({ model }: { readonly model: QuestionModel }): JSX.Element {
  const input = useRef<HTMLTextAreaElement | null>(null);
  // The field opens to be typed in: the keys go to it, not to the sky.
  useEffect(() => {
    input.current?.focus();
  }, []);
  const send = (event: Event): void => {
    event.preventDefault();
    void model.ask(model.draft.value);
  };
  return (
    <form
      class="question-window question__field"
      onSubmit={send}
      onKeyDown={(event) => {
        closeOnEscape(event, model);
      }}
    >
      <FailureLine model={model} />
      <textarea
        ref={input}
        class="question__input"
        aria-label={locale.strings.askLabel}
        placeholder={locale.strings.askPlaceholder}
        maxLength={MAX_QUESTION}
        rows={3}
        value={model.draft.value}
        onInput={(event) => {
          model.setDraft(event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          // Enter sends, Shift+Enter breaks the line.
          if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) send(event);
        }}
      />
      <div class="question__buttons">
        <button
          type="button"
          class="question-button"
          onClick={() => {
            closeField(model);
          }}
        >
          {locale.strings.askClose}
        </button>
        <button type="submit" class="question-button question-button--main">
          {locale.strings.ask}
        </button>
      </div>
    </form>
  );
}

/** Escape closes the field from the text or its buttons, as it closes a window. */
function closeOnEscape(event: KeyboardEvent, model: QuestionModel): void {
  // An Escape that cancels a word being composed (IME) is the composer's.
  if (event.key !== 'Escape' || event.isComposing) return;
  event.preventDefault();
  closeField(model);
}

/** Close the field; the focus goes back to «Спросить», which stands in its place once it is drawn. */
function closeField(model: QuestionModel): void {
  model.closeField();
  setTimeout(() => {
    document.querySelector<HTMLElement>('.question__open')?.focus();
  }, 0);
}

/** The text of the sign that stands where «Спросить» was: the waiting, or «ответ готов» while the move waits. */
function waitingText(ready: boolean): string {
  return ready ? locale.strings.answerReady : `${locale.strings.waiting} ${locale.strings.waitingHint}`;
}

/** Stands in the corner of the button it replaces; read aloud by the status line of `AskCorner`. */
function Waiting({ ready }: { readonly ready: boolean }): JSX.Element {
  return (
    <div class="question-window question__waiting" aria-hidden="true">
      {ready ? (
        <span>{locale.strings.answerReady}</span>
      ) : (
        <>
          <span class="question__pulse">{locale.strings.waiting}</span>
          <span class="question__hint">{locale.strings.waitingHint}</span>
        </>
      )}
    </div>
  );
}

/** The three suggested questions, each asked by one tap. */
function NextQuestions({
  model,
  next,
}: {
  readonly model: QuestionModel;
  readonly next: AnsweredQuestion['next'];
}): JSX.Element | null {
  if (next.length === 0) return null;
  return (
    <>
      <h3 class="question__subtitle">{locale.strings.answerNext}</h3>
      <div class="question__next">
        {next.map((text, i) => (
          // The same suggestion may stand twice.
          <button
            key={i}
            type="button"
            class="question-button"
            onClick={() => {
              void model.askNext(i === 0 ? 1 : i === 1 ? 2 : 3);
            }}
          >
            {text}
          </button>
        ))}
      </div>
    </>
  );
}

function Answer({
  model,
  answer,
  dryRun,
}: {
  readonly model: QuestionModel;
  readonly answer: AnsweredQuestion;
  readonly dryRun: boolean;
}): JSX.Element {
  const root = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => {
    model.closeAnswer();
  }, [model]);
  // The answer holds the keys while it is read; the sky stays alive and takes the pointer.
  useModal(root, close, { blocking: false, focus: 'self' });
  return (
    <div
      class="question-window question__answer"
      role="dialog"
      aria-label={answer.question}
      tabIndex={-1}
      ref={root}
    >
      <h2 class="question__title">{answer.question}</h2>
      <p class="question__text">{answer.answer}</p>
      <h3 class="question__subtitle">{locale.strings.answerRoute}</h3>
      <ol class="question__route">
        {answer.route.map((step) => (
          <li key={step.knowledge}>
            <b>{step.name}</b> — {step.why}
          </li>
        ))}
      </ol>
      <p class="question__mark">{locale.verification[answer.verification]}</p>
      {/* A dry page: the service answers and keeps nothing (F001, item 11). */}
      {dryRun ? <p class="question__mark question__dry">{locale.strings.answerDry}</p> : null}
      <FailureLine model={model} />
      <NextQuestions model={model} next={answer.next} />
      <button
        type="button"
        class="question-button question__close"
        onClick={() => {
          model.closeAnswer();
        }}
      >
        {locale.strings.answerClose}
      </button>
    </div>
  );
}

/** The answer being read; `dryRun` — the page is a dry run (`?dry`), and the answer says it was not kept. */
export function QuestionWindow({
  model,
  dryRun,
}: {
  readonly model: QuestionModel;
  readonly dryRun: boolean;
}): JSX.Element | null {
  const answer = model.answer.value;
  return showing(model) === 'answer' && answer !== null ? (
    <Answer model={model} answer={answer} dryRun={dryRun} />
  ) : null;
}

/** The field to type the question in. */
export function QuestionField({ model }: { readonly model: QuestionModel }): JSX.Element | null {
  return showing(model) === 'field' ? <Field model={model} /> : null;
}

/**
 * The failure of the last question when the field and the answer are shut: its own line over the row of
 * buttons (the plan of 1.4), with «Повторить» and a way to close it. With the field or the answer open the
 * failure stands inside them, as before.
 */
export function QuestionFailure({ model }: { readonly model: QuestionModel }): JSX.Element | null {
  const failure = model.failure.value;
  if (failure === null || showing(model) !== 'button') return null;
  return (
    <div class="question-window question__notice">
      <p class="question__failure" role="alert">
        {failureText(failure)}
      </p>
      <div class="question__notice-buttons">
        {model.canRepeat.value && (
          <button
            type="button"
            class="question-button question-button--main"
            onClick={() => {
              void model.repeat();
            }}
          >
            {locale.strings.askRepeat}
          </button>
        )}
        <button
          type="button"
          class="question-button"
          onClick={() => {
            model.dismissFailure();
          }}
        >
          {locale.strings.askClose}
        </button>
      </div>
    </div>
  );
}

/**
 * «Спросить» in the bottom corner, or the waiting in its place while the AI answers. `ready` — the answer has
 * come but the move to it waits (a flight or the card): the sign says «ответ готов» instead of the waiting.
 */
export function AskCorner({
  model,
  ready,
}: {
  readonly model: QuestionModel;
  readonly ready?: ReadonlySignal<boolean>;
}): JSX.Element {
  const now = showing(model);
  const isReady = ready?.value ?? false;
  return (
    <>
      {/* Always in the page: a screen reader tells a status line only when its text changes. */}
      <span class="question__status" role="status">
        {now === 'waiting' ? waitingText(isReady) : ''}
      </span>
      {now === 'waiting' && <Waiting ready={isReady} />}
      {now === 'button' && (
        <button
          type="button"
          class="question-button question__open"
          onClick={() => {
            model.openField();
          }}
        >
          {locale.strings.ask}
        </button>
      )}
    </>
  );
}
