// The assembly of the answer's reveal (spec F001 1.4, tasks T75, T77): the fog, the director over the journey, the
// record of the last answer, the engine's side and the gate every input asks. Like main.ts, it knows every layer and
// holds no rules: they are in `game/answerReveal.ts`, `game/revealDirector.ts`, `game/revealGate.ts`.

import { signal } from '@preact/signals-core';
import { sessionLastAnswer } from '../api/lastAnswer';
import type { SessionStorageLike } from '../api/pending';
import { engineReveal, type RevealSurface } from '../engine/reveal/revealAdapter';
import { AnswerFog } from '../game/reveal/answerFog';
import { AnswerReveal } from '../game/reveal/answerReveal';
import type { CameraRig } from '../game/camera/camera';
import { fogReading, type FogReading } from '../game/reveal/fogReading';
import { GestureGate } from '../game/input/inputGate';
import type { Journey } from '../game/journey/journey';
import { JourneyStage } from '../game/journey/journeyStage';
import type { AnswerStore, LastAnswer } from '../game/reveal/lastAnswer';
import type { PageApi } from '../game/journey/pageStars';
import type { RouteChoice } from '../game/sky/routeChoice';
import { answerOpened } from '../game/sky/routeSteps';
import { RevealDirector } from '../game/answer/revealDirector';
import { RevealGate } from '../game/reveal/revealGate';
import type { StarStore } from '../game/sky/stars';
import type { Vec3 } from '../game/core/vec';
import type { Asking } from '../game/answer/asking';
import type { AnswerButtonModel } from '../ui/answer/AnswerButton';
import type { FogSwitch } from '../ui/meter/Meter';

/** What the reveal needs of the page. */
export interface AnswerDeps {
  readonly api: PageApi;
  readonly stars: StarStore;
  readonly journey: Journey;
  readonly camera: CameraRig;
  readonly route: RouteChoice;
  /** The sky's reveal surface; `null` until the renderer is up. */
  readonly surface: () => RevealSurface | null;
  /** The tab's storage; `null` where the browser gives none (the record is kept until the page ends). */
  readonly storage: SessionStorageLike | null;
  /** `?dry`: the service keeps nothing, so the record holds the answer. */
  readonly dry: boolean;
  /** `?debug`: the spread takes 20 s, and the meter has a button for the fog. */
  readonly debug: boolean;
  /** `prefers-reduced-motion`. */
  readonly reducedMotion: boolean;
  /** A links show still holds the camera or fades its threads: the transfer to the answer waits (F002 1.2). */
  readonly busy?: () => boolean;
}

export interface AnswerAssembly {
  readonly director: RevealDirector;
  readonly reveal: AnswerReveal;
  readonly gate: RevealGate;
  /** What the gestures ask of the gate. */
  readonly gestures: GestureGate;
  /** The meter's «Туман ответа» (`?debug`). */
  readonly fogSwitch: FogSwitch;
  /** `atlasFog()`. */
  readonly reading: () => FogReading;
}

/** The tab's storage, or `null` where the browser gives none. */
export function storageOf(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** «Ответ»: the last answer and the button that opens it. */
export function answerButton(asking: Asking): AnswerButtonModel {
  return {
    lastAnswer: asking.lastAnswer,
    windowOpen: asking.windowOpen,
    available: asking.answerAvailable,
    openAnswer: () => {
      asking.openAnswer();
    },
  };
}

/** A record kept in memory, for a browser that gives no storage. */
function memoryRecord(): AnswerStore {
  let kept: LastAnswer | null = null;
  return {
    load: () => kept,
    save: (record) => {
      kept = record;
    },
    clear: () => {
      kept = null;
    },
  };
}

export function makeAnswer(deps: AnswerDeps): AnswerAssembly {
  const { journey, stars, camera } = deps;
  const fog = new AnswerFog();
  const gate = new RevealGate();
  const store = deps.storage === null ? memoryRecord() : sessionLastAnswer(deps.storage, deps.dry);
  const stage = new JourneyStage(journey, stars, deps.busy);
  const engine = engineReveal(deps.surface, fog);
  const reveal = new AnswerReveal(stage, fog, stars, store, {
    keepAnswer: deps.dry,
    slow: deps.debug,
    reduced: deps.reducedMotion,
    engine,
    opened: (questionId) => {
      answerOpened(deps.route, questionId);
    },
  });
  // Where the fog waits: round the star the author stands at, else where the camera looks.
  const fogPlace = (): Vec3 => {
    const standing = journey.standingAt.peek();
    return (standing === null ? undefined : stars.get(standing)?.position) ?? camera.lookingAt();
  };
  const director = new RevealDirector({
    reveal,
    stage,
    veil: stars,
    store,
    api: deps.api,
    engine,
    fogPlace,
    gate,
    adoptDry: (answer) => {
      deps.api.adoptDry(answer);
    },
  });
  const held = signal(false);
  return {
    director,
    reveal,
    gate,
    gestures: new GestureGate(gate, () => director.skip()),
    fogSwitch: {
      held,
      toggle: () => {
        held.value = !held.value;
        if (held.value) reveal.holdFog(fogPlace());
        else reveal.releaseFog();
      },
    },
    reading: () => fogReading({ fog, reveal, stars }),
  };
}
