// The buttons at the current star (task T35): «Читать», «Дальше по маршруту», «Другие пути» with what is
// left, and the switch between the explorer and the atlas (game design, section 8; §45).

import type { JSX } from 'preact';
import type { WaysMode } from '../game/ways';
import type { SkyWindowsModel } from './SkyWindows';
import { STRINGS } from './strings';
import './ways.css';

const MODES: readonly { readonly mode: WaysMode; readonly text: string }[] = [
  { mode: 'explorer', text: STRINGS.modeExplorer },
  { mode: 'atlas', text: STRINGS.modeAtlas },
];

type Journey = SkyWindowsModel['journey'];

function Buttons({ model }: { readonly model: SkyWindowsModel }): JSX.Element {
  const { journey } = model;
  const next = journey.nextStep.value;
  const nextName = next === null ? undefined : model.starName(next);
  const shown = journey.ways.value;
  const left = shown?.remaining ?? 0;
  return (
    <div class="ways__row">
      <button
        type="button"
        class="ways__button"
        aria-label={STRINGS.readLabel}
        onClick={() => {
          journey.openCard(null);
        }}
      >
        {STRINGS.read}
      </button>
      {next !== null && (
        <button
          type="button"
          class="ways__button ways__button--route"
          onClick={() => {
            void journey.flyTo(next);
          }}
        >
          {STRINGS.nextOnRoute}
          {nextName !== undefined && <span class="ways__sub">{nextName}</span>}
        </button>
      )}
      {shown?.canPage === true && (
        <button
          type="button"
          class="ways__button"
          onClick={() => {
            journey.moreWays();
          }}
        >
          {STRINGS.moreWays}
          {left > 0 && (
            <span class="ways__sub">
              {STRINGS.waysLeft} {left}
            </span>
          )}
        </button>
      )}
    </div>
  );
}

function Modes({ journey }: { readonly journey: Journey }): JSX.Element {
  return (
    <div class="ways__modes" role="radiogroup" aria-label={STRINGS.mode}>
      {MODES.map(({ mode, text }) => (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={journey.mode.value === mode}
          class="ways__mode"
          onClick={() => {
            journey.setMode(mode);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function WaysButtons({ model }: { readonly model: SkyWindowsModel }): JSX.Element | null {
  if (model.journey.standingAt.value === null) return null;
  return (
    <nav class="ways" aria-label={STRINGS.waysBar}>
      <Buttons model={model} />
      <Modes journey={model.journey} />
    </nav>
  );
}
