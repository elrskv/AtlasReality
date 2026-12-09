// The windows of a question (task T22; spec F001, «Поведение»): the button and the field, the waiting, the
// answer with its route, the mark and three next questions, and the failure. The sky stays alive under
// them. They read the state of `Asking` through signals and call its actions; they never call the service.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { AskFailure } from '../game/asking';
import type { AnsweredQuestion } from '../game/model';
import './question.css';
import { STRINGS, VERIFICATION_MARKS } from './strings';

/** What the windows need of asking; `Asking` fits it. */
export interface QuestionModel {
  readonly fieldOpen: ReadonlySignal<boolean>;
  readonly busy: ReadonlySignal<boolean>;
  readonly answer: ReadonlySignal<AnsweredQuestion | null>;
  readonly failure: ReadonlySignal<AskFailure | null>;
  readonly draft: ReadonlySignal<string>;
  openField(): void;
  closeField(): void;
  setDraft(text: string): void;
  closeAnswer(): void;
  dismissFailure(): void;
  ask(text: string): Promise<void>;
  askNext(n: 1 | 2 | 3): Promise<void>;
}

/** The longest question the service keeps. */
const MAX_QUESTION = 1_000;

const failureText = (failure: AskFailure): string => {
  if (failure.reason === 'service') return failure.message;
  return failure.reason === 'lost' ? STRINGS.askLost : STRINGS.askNotSent;
};

function Field({ model }: { readonly model: QuestionModel }): JSX.Element {
  const failure = model.failure.value;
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
    <form class="question-window question__field" onSubmit={send}>
      {failure !== null && (
        <p class="question__failure" role="alert">
          {failureText(failure)}
        </p>
      )}
      <textarea
        ref={input}
        class="question__input"
        aria-label={STRINGS.askLabel}
        placeholder={STRINGS.askPlaceholder}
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
            model.closeField();
          }}
        >
          {STRINGS.askClose}
        </button>
        <button type="submit" class="question-button question-button--main">
          {STRINGS.ask}
        </button>
      </div>
    </form>
  );
}

function Waiting(): JSX.Element {
  return (
    <div class="question-window question__waiting" role="status">
      <span class="question__pulse">{STRINGS.waiting}</span>
      <span class="question__hint">{STRINGS.waitingHint}</span>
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
      <h3 class="question__subtitle">{STRINGS.answerNext}</h3>
      <div class="question__next">
        {next.map((text, i) => (
          <button
            key={text}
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
}: {
  readonly model: QuestionModel;
  readonly answer: AnsweredQuestion;
}): JSX.Element {
  return (
    <div class="question-window question__answer" role="dialog" aria-label={answer.question}>
      <h2 class="question__title">{answer.question}</h2>
      <p class="question__text">{answer.answer}</p>
      <h3 class="question__subtitle">{STRINGS.answerRoute}</h3>
      <ol class="question__route">
        {answer.route.map((step) => (
          <li key={step.knowledge}>
            <b>{step.name}</b> — {step.why}
          </li>
        ))}
      </ol>
      <p class="question__mark">{VERIFICATION_MARKS[answer.verification]}</p>
      <NextQuestions model={model} next={answer.next} />
      <button
        type="button"
        class="question-button question__close"
        onClick={() => {
          model.closeAnswer();
        }}
      >
        {STRINGS.answerClose}
      </button>
    </div>
  );
}

export function QuestionWindow({ model }: { readonly model: QuestionModel }): JSX.Element | null {
  if (model.busy.value) return <Waiting />;
  const answer = model.answer.value;
  if (answer !== null) return <Answer model={model} answer={answer} />;
  if (model.fieldOpen.value) return <Field model={model} />;
  return (
    <button
      type="button"
      class="question-button question__open"
      onClick={() => {
        model.openField();
      }}
    >
      {STRINGS.ask}
    </button>
  );
}
