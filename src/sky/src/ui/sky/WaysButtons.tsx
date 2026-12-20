// The buttons at the current star (task T35): «Читать», «Дальше по маршруту», «Другие пути» with what is
// left, and the switch between the explorer and the atlas (game design, section 8; §45). The buttons stand
// above the question's field, the switch beside «Спросить» (the dock, `ways.css`).

import type { JSX } from 'preact';
import type { WaysMode } from '../../game/sky/ways';
import type { SkyWindowsModel } from '../card/SkyWindows';
import { locale } from '../locales/locale';
import './ways.css';

const MODES: readonly { readonly mode: WaysMode; readonly text: string }[] = [
  { mode: 'explorer', text: locale.strings.modeExplorer },
  { mode: 'atlas', text: locale.strings.modeAtlas },
];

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
        aria-label={locale.strings.readLabel}
        onClick={() => {
          journey.openCard(null);
        }}
      >
        {locale.strings.read}
      </button>
      {next !== null && (
        <button
          type="button"
          class="ways__button ways__button--route"
          onClick={() => {
            void journey.flyTo(next);
          }}
        >
          {locale.strings.nextOnRoute}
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
          {locale.strings.moreWays}
          {left > 0 && (
            <span class="ways__sub">
              {locale.strings.waysLeft} {left}
            </span>
          )}
        </button>
      )}
    </div>
  );
}

/** The switch between the explorer and the atlas, in the bottom corner. */
export function ModeSwitch({ model }: { readonly model: SkyWindowsModel }): JSX.Element | null {
  const { journey } = model;
  if (journey.standingAt.value === null) return null;
  return (
    <div class="ways__modes" role="group" aria-label={locale.strings.mode}>
      {MODES.map(({ mode, text }) => (
        <button
          key={mode}
          type="button"
          aria-pressed={journey.mode.value === mode}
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
    <nav class="ways" aria-label={locale.strings.waysBar}>
      <Buttons model={model} />
    </nav>
  );
}
