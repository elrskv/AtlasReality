// Mounts the windows over the canvas. The windows read the game state through signals and call game
// actions; they never draw the scene and never call the service (frontend standard, section 2).

import '@fontsource/inter/cyrillic-400.css';
import '@fontsource/inter/cyrillic-500.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '../core/style.css';
// Loading this module hooks signals into Preact: a component that reads `signal.value` re-renders when it
// changes. The components import only its types, which are erased, so the hook must be loaded here.
import '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import { render, type JSX } from 'preact';
import type { BootPhase } from '../../game/core/boot';
import type { QualityTier } from '../../game/core/quality';
import type { AreaLabel, Plate } from '../../game/labels/labels';
import type { LabelCandidate } from '../../game/labels/starLabels';
import type { AnswerButtonModel } from '../answer/AnswerButton';
import { BootScreen } from './BootScreen';
import { QuestionFailure, type FailureModel } from '../answer/QuestionFailure';
import { locale } from '../locales/locale';
import { Meter, type MeterModel } from '../meter/Meter';
import type { LabelPlacer } from '../sky/labelPlacer';
import { NoticeLine, type NoticeModel } from './NoticeLine';
import { SkyCard, type SkyWindowsModel } from '../card/SkyWindows';
import { Layer } from '../core/Layer';
import { Reticle } from '../sky/Reticle';
import { SkyLabels } from '../sky/SkyLabels';
import { AskCorner, QuestionField, QuestionWindow, type QuestionModel } from '../answer/QuestionWindow';
import { TopBar } from './TopBar';
import { ModeSwitch, WaysButtons } from '../sky/WaysButtons';

export interface UiModel {
  readonly phase: ReadonlySignal<BootPhase>;
  /** «Ответ» (the answer comes back to be read) and «ответ готов» in the waiting sign. */
  readonly answerButton: AnswerButtonModel;
  readonly answerReady: ReadonlySignal<boolean>;
  /** The same page in the simple mode (`?tier=simple`): the link of the message when WebGPU did not start. */
  readonly simpleHref: string;
  /** Reload the page: the button of the message when the video card was lost. */
  readonly reload: () => void;
  /** The service's text while the phase is `broken`. */
  readonly problem: ReadonlySignal<string | null>;
  readonly tier: ReadonlySignal<QualityTier | null>;
  /** The line of messages: what did not reach the atlas, and the end of a writing; touching the line hides it. */
  readonly notices: NoticeModel;
  /** The question: field, waiting, answer. */
  readonly question: QuestionModel;
  /** The page is a dry run (`?dry`): the answer window says the answer was not kept (F001, item 11). */
  readonly dryRun: boolean;
  /** The meter panel: `?meter` or `?debug` in the address; `null` without them. */
  readonly meter: MeterModel | null;
  /** The top line, the buttons at the star and the card. */
  readonly sky: SkyWindowsModel;
  /** The canvas the game's own cursor follows. */
  readonly canvas: HTMLElement;
  /** The plate of the named star, the areas at the constellations, and the crosshair's closing. */
  readonly plate: ReadonlySignal<Plate | null>;
  readonly areas: ReadonlySignal<readonly AreaLabel[]>;
  /** The stars named without the cursor (clarification 25). */
  readonly starLabels: ReadonlySignal<readonly LabelCandidate[]>;
  readonly onWay: ReadonlySignal<boolean>;
  /** Moves the labels with the camera, every frame. */
  readonly placer: LabelPlacer;
}

/**
 * What the author does at the bottom, from the top down: the line of notices, the field of the question, the
 * buttons at the star, and the corner row — «Спросить» (or the waiting) and the switch of modes. They stand
 * in one column, so none can cover another whatever the width of the screen.
 */
function Dock({
  model,
  line,
  failure,
}: {
  readonly model: UiModel;
  readonly line: boolean;
  readonly failure: boolean;
}): JSX.Element {
  return (
    <div class="dock">
      {line && <NoticeLine model={model.notices} />}
      <QuestionField model={model.question} />
      {/* The failure of a question stands in its own line over the row of buttons (clarification 27). */}
      {failure && <QuestionFailure model={model.question} />}
      <WaysButtons model={model.sky} />
      <div class="dock__corner">
        <AskCorner model={model.question} ready={model.answerReady} answerButton={model.answerButton} />
        <ModeSwitch model={model.sky} />
      </div>
    </div>
  );
}

/**
 * The line over the open card (and over the lost sky's message): the notices, and under them the failure of a
 * question when it floats too. Outside the switched-off layer, so «Читать» and «Повторить» still work.
 */
export function FloatingLine({
  notices,
  question,
  failure,
}: {
  readonly notices: NoticeModel;
  readonly question: FailureModel;
  readonly failure: boolean;
}): JSX.Element {
  return (
    <div class="notice-float">
      <NoticeLine model={notices} />
      {failure && <QuestionFailure model={question} />}
    </div>
  );
}

function Overlay({ model }: { readonly model: UiModel }): JSX.Element {
  const phase = model.phase.value;
  const cardOpen = model.sky.card.value.status !== 'closed';
  // The card and the line of messages outlive the video card (F002, clarification 20): with the sky lost they
  // stand over its message. With the card open the line leaves the switched-off layer, so «Читать» still works.
  const lost = phase === 'lost';
  const floating = lost || (phase === 'ready' && cardOpen);
  // The failure of a question floats with it while the card is open: under the switched-off layer it would be
  // hidden and out of reach (clarification 27). With the card shut it stays in the dock.
  const failureFloats = phase === 'ready' && cardOpen;
  return (
    <>
      {/* Under the open card these are switched off too: the lost sky's «Перезагрузить» would drop a trial card
          (clarification 20), and the card is no aria-modal window — the line of messages over it is its own. */}
      <Layer inert={cardOpen}>
        <BootScreen
          phase={model.phase}
          problem={model.problem}
          simpleHref={model.simpleHref}
          reload={model.reload}
        />
        {/* The meter is a tool beside the game: the answer and the card, drawn later, lie above it. */}
        {model.meter !== null && <Meter model={model.meter} tier={model.tier} />}
      </Layer>
      {/* Later siblings lie above: the labels under the windows, the game's cursor above everything. */}
      {phase === 'ready' && (
        <>
          {/* The card holds the touches and the keys: what is under it is switched off. */}
          <Layer inert={cardOpen}>
            <SkyLabels
              plate={model.plate}
              areas={model.areas}
              stars={model.starLabels}
              tier={model.tier}
              placer={model.placer}
            />
            <TopBar journey={model.sky.journey} resetView={model.sky.resetView} />
            <Dock model={model} line={!floating} failure={!failureFloats} />
            <QuestionWindow model={model.question} dryRun={model.dryRun} />
          </Layer>
        </>
      )}
      {(phase === 'ready' || lost) && <SkyCard model={model.sky} />}
      {floating && <FloatingLine notices={model.notices} question={model.question} failure={failureFloats} />}
      <Reticle canvas={model.canvas} closed={model.onWay} />
    </>
  );
}

export function mountUi(root: HTMLElement, model: UiModel): () => void {
  document.title = locale.page.title;
  model.canvas.setAttribute('aria-label', locale.page.canvasLabel);
  render(<Overlay model={model} />, root);
  return () => {
    render(null, root);
  };
}
