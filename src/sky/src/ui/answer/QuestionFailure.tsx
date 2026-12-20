// The failure of a question (spec F001 1.4, clarification 27): told in one place at a time, so there is one
// `role="alert"` for it — inside the field (a typed question), inside the open answer (its own suggested
// question), or in its own line (everything else, also a new question that failed while an old answer is open):
// over the row of buttons, or, with a card open, in the floating line over the card (`FloatingLine`, mount.tsx).

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { AskFailure } from '../../game/answer/asking';
import type { AnsweredQuestion } from '../../game/core/model';
import { locale } from '../locales/locale';
import './question.css';

/** What the failure's places need of asking; `QuestionModel` extends it. */
export interface FailureModel {
  readonly fieldOpen: ReadonlySignal<boolean>;
  readonly busy: ReadonlySignal<boolean>;
  readonly answer: ReadonlySignal<AnsweredQuestion | null>;
  readonly failure: ReadonlySignal<AskFailure | null>;
  readonly canRepeat: ReadonlySignal<boolean>;
  /**
   * The failure is of the open answer's own suggested question: it stands inside the answer. Otherwise
   * (absent too) it stands in the field or in its own line. Fed by the game (T77).
   */
  readonly failureOfAnswer?: ReadonlySignal<boolean>;
  dismissFailure(): void;
  repeat(): Promise<void>;
}

/** Where a failure is told. */
type FailureHome = 'none' | 'field' | 'answer' | 'line';

function failureHome(model: FailureModel): FailureHome {
  if (model.failure.value === null || model.busy.value) return 'none';
  if (model.answer.value !== null) return model.failureOfAnswer?.value === true ? 'answer' : 'line';
  return model.fieldOpen.value ? 'field' : 'line';
}

const failureText = (failure: AskFailure): string =>
  failure.reason === 'service' ? failure.message : locale.strings.askLost;

/** Focus goes to the element a moment later, once the button that stood in its place is drawn. */
export function focusLater(selector: string): void {
  setTimeout(() => {
    document.querySelector<HTMLElement>(selector)?.focus();
  }, 0);
}

/** The failure inside the field or the answer; «Повторить» sends the same question again. */
export function FailureLine({
  model,
  home,
}: {
  readonly model: FailureModel;
  readonly home: 'field' | 'answer';
}): JSX.Element | null {
  const failure = model.failure.value;
  if (failure === null || failureHome(model) !== home) return null;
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

/**
 * The failure in its own line over the row of buttons, with «Повторить» and a way to close it, whenever it is
 * not the field's or the open answer's: so a failed new question shows here even while an old answer is open.
 */
export function QuestionFailure({ model }: { readonly model: FailureModel }): JSX.Element | null {
  const failure = model.failure.value;
  if (failure === null || failureHome(model) !== 'line') return null;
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
              focusLater('.question__open');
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
            focusLater('.question__open');
          }}
        >
          {locale.strings.askClose}
        </button>
      </div>
    </div>
  );
}
