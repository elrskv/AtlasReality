// The top line (task T21): «Назад» at the left, the name of the current star with its large area above it,
// and «⌖» at the right. «Назад» is always there: with nothing behind it draws the camera back. The line lets touches through to the sky except on its buttons.

import type { JSX } from 'preact';
import type { SkyJourney } from './SkyWindows';
import { LARGE_AREA_NAMES, STRINGS } from './strings';
import './topbar.css';

interface Props {
  readonly journey: SkyJourney;
  readonly resetView: () => void;
}

export function TopBar({ journey, resetView }: Props): JSX.Element {
  const view = journey.knowledge.value;
  const area = view?.largeAreas[0];
  return (
    <header class="topbar">
      <button
        type="button"
        class="topbar__button"
        aria-label={STRINGS.backLabel}
        onClick={() => {
          void journey.back();
        }}
      >
        <span aria-hidden="true">←</span> {STRINGS.back}
      </button>
      <div class="topbar__place" aria-live="polite">
        {area !== undefined && <div class="topbar__area">{LARGE_AREA_NAMES[area]}</div>}
        <div class="topbar__name">{journey.standingName.value}</div>
      </div>
      <button
        type="button"
        class="topbar__button topbar__button--round"
        aria-label={STRINGS.resetView}
        title={STRINGS.resetView}
        onClick={resetView}
      >
        <span aria-hidden="true">⌖</span>
      </button>
    </header>
  );
}
