// The «Лететь» panel of scheme 3 (spec F001 1.4, clarification 28): on a touch screen the first touch chooses
// a way by its direction, and this panel names it — the star and the kind of the link — with one big button.
// The panel is drawn only while a way is chosen by touch; with a mouse the cursor names a way and a click flies.
// At the bottom edge it stands under the line of messages and over the row of buttons (see `Dock`), and on a
// touch screen it takes the place of the plate of the way under the cursor.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import { locale } from './locale';
import './ways.css';

/** The way the author has chosen with a touch. */
export interface ChosenWay {
  /** The star the way leads to. */
  readonly name: string;
  /** The caption of the link from the current star («теория», «часть»…); `null` where there is none. */
  readonly caption: string | null;
}

/** What the panel needs; `main.ts` builds it from the game's hint and the plate (task T77). */
export interface FlyModel {
  /** `null` — no way is chosen by touch, no panel. */
  readonly way: ReadonlySignal<ChosenWay | null>;
  /** Fly to the chosen way, as a click on it does with a mouse. */
  fly(): void;
}

export function FlyButton({ model }: { readonly model: FlyModel }): JSX.Element | null {
  const way = model.way.value;
  if (way === null) return null;
  return (
    <div class="fly" role="group" aria-label={locale.strings.flyPanel}>
      <div class="fly__way">
        <span class="fly__name">{way.name}</span>
        {way.caption !== null && <span class="fly__kind">{way.caption}</span>}
      </div>
      <button
        type="button"
        class="fly__button"
        aria-label={locale.strings.flyLabel(way.name)}
        onClick={() => {
          model.fly();
        }}
      >
        {locale.strings.fly}
      </button>
    </div>
  );
}
