// Mounts the windows over the canvas. The windows read the game state through signals and call game
// actions; they never draw the scene and never call the service (frontend standard, section 2).

import '@fontsource/inter/cyrillic-400.css';
import '@fontsource/inter/cyrillic-500.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import './style.css';
// Loading this module hooks signals into Preact: a component that reads `signal.value` re-renders when it
// changes. The components import only its types, which are erased, so the hook must be loaded here.
import '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import { render, type JSX } from 'preact';
import type { BootPhase } from '../game/boot';
import type { FrameStats, Measurement } from '../game/frameStats';
import type { Notice } from '../game/journey';
import type { QualityTier } from '../game/quality';
import { BootScreen } from './BootScreen';
import { Meter } from './Meter';
import { NoticeLine } from './NoticeLine';

export interface UiModel {
  readonly phase: ReadonlySignal<BootPhase>;
  /** The service's text while the phase is `broken`. */
  readonly problem: ReadonlySignal<string | null>;
  readonly tier: ReadonlySignal<QualityTier | null>;
  readonly frameStats: ReadonlySignal<FrameStats | null>;
  readonly measurement: ReadonlySignal<Measurement>;
  /** Measure the video card's time per frame now. */
  readonly measure: () => void;
  /** What did not reach the atlas; touching the line hides it. */
  readonly notice: ReadonlySignal<Notice | null>;
  readonly dismissNotice: () => void;
  /** `?meter` in the address. */
  readonly showMeter: boolean;
}

function Overlay({ model }: { readonly model: UiModel }): JSX.Element {
  return (
    <>
      <BootScreen phase={model.phase} problem={model.problem} />
      <NoticeLine notice={model.notice} dismiss={model.dismissNotice} />
      {model.showMeter && (
        <Meter
          stats={model.frameStats}
          tier={model.tier}
          measurement={model.measurement}
          measure={model.measure}
        />
      )}
    </>
  );
}

export function mountUi(root: HTMLElement, model: UiModel): () => void {
  render(<Overlay model={model} />, root);
  return () => {
    render(null, root);
  };
}
