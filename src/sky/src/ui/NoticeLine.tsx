// A short line at the bottom when something the author did did not reach the atlas (spec F001,
// clarification 10). It stays until it is touched or the next flight; there is no retry.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { Notice } from '../game/journey';
import { locale } from './locale';

interface Props {
  readonly notice: ReadonlySignal<Notice | null>;
  readonly dismiss: () => void;
}

const TEXTS: Readonly<Record<Notice, string>> = {
  'flight-not-written': locale.strings.flightNotWritten,
  'flight-refused': locale.strings.flightRefused,
  'back-failed': locale.strings.backFailed,
};

/** The live region stays in the page, so a screen reader hears the line when it appears. */
export function NoticeLine({ notice, dismiss }: Props): JSX.Element {
  const current = notice.value;
  return (
    <div class="notice-area" aria-live="polite">
      {current !== null && (
        <button type="button" class="notice" onClick={dismiss}>
          {TEXTS[current]}
        </button>
      )}
    </div>
  );
}
