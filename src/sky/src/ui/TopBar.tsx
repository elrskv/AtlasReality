// The top line (task T21): «Назад» at the left, the name of the current star with its large area above it,
// and «⌖» at the right. The line lets touches through to the sky except on its buttons.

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
  const canGoBack = journey.cameFrom.value !== null;
  return (
    <header class="topbar">
      <button
        type="button"
        class="topbar__button"
        disabled={!canGoBack}
        aria-label={STRINGS.backLabel}
        onClick={() => {
          void journey.back();
        }}
      >
        <span aria-hidden="true">←</span> {STRINGS.back}
      </button>
      <div class="topbar__place" aria-live="polite">
        {area !== undefined && <div class="topbar__area">{LARGE_AREA_NAMES[area]}</div>}
        <div class="topbar__name">{view?.star.name ?? ''}</div>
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
