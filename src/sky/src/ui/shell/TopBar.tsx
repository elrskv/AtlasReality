// The top line (task T21): «Назад» at the left, the name of the current star with its large area above it,
// and «⌖» at the right. «Назад» is always there: with nothing behind it draws the camera back. The line lets touches through to the sky except on its buttons.

import type { JSX } from 'preact';
import type { SkyJourney } from '../card/SkyWindows';
import { locale } from '../locales/locale';
import './topbar.css';

interface Props {
  readonly journey: SkyJourney;
  readonly resetView: () => void;
}

export function TopBar({ journey, resetView }: Props): JSX.Element {
  const area = journey.standingArea.value;
  return (
    <header class="topbar">
      <button
        type="button"
        class="topbar__button"
        aria-label={locale.strings.backLabel}
        onClick={() => {
          void journey.back();
        }}
      >
        <span aria-hidden="true">←</span> {locale.strings.back}
      </button>
      <div class="topbar__place" aria-live="polite">
        {area !== null && <div class="topbar__area">{locale.largeAreas[area]}</div>}
        <div class="topbar__name">{journey.standingName.value}</div>
      </div>
      <button
        type="button"
        class="topbar__button topbar__button--round"
        aria-label={locale.strings.resetView}
        title={locale.strings.resetView}
        onClick={resetView}
      >
        <span aria-hidden="true">⌖</span>
      </button>
    </header>
  );
}
