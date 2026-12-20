// «Ответ» (spec F001 1.4, clarification 27): the button that opens the last answer. It stands in the corner row
// of the dock, beside «Спросить» and the switch of modes, while there is a last answer and its window is shut;
// it is not a line of messages. Closing the window leaves the button, so the answer can be read again
// wherever the author has flown. The window never opens by itself: only this button opens it.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { AnsweredQuestion } from '../../game/core/model';
import { locale } from '../locales/locale';
import './question.css';

/** What the button needs of asking; `Asking` fits it (task T75). */
export interface AnswerButtonModel {
  /** The last answer received and not replaced by a newer one; `null` — there is none, no button. */
  readonly lastAnswer: ReadonlySignal<AnsweredQuestion | null>;
  /** The answer window is open: the button gives way to it. */
  readonly windowOpen: ReadonlySignal<boolean>;
  /** The game lets the answer be opened: a last answer exists and no reveal of an answer is running. */
  readonly available: ReadonlySignal<boolean>;
  openAnswer(): void;
}

export function AnswerButton({ model }: { readonly model: AnswerButtonModel }): JSX.Element | null {
  const last = model.lastAnswer.value;
  if (last === null || !model.available.value || model.windowOpen.value) return null;
  return (
    <button
      type="button"
      class="question-button question__answer-open"
      aria-label={locale.strings.answerOpenLabel(last.question)}
      onClick={() => {
        model.openAnswer();
      }}
    >
      {locale.strings.answerOpen}
    </button>
  );
}
