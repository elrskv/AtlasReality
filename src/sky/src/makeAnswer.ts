// The assembly of the answer's reveal (spec F001 1.4, tasks T75, T77): the fog, the director over the journey, the
// record of the last answer, the engine's side and the gate every input asks. Like main.ts, it knows every layer and
// holds no rules: they are in `game/answerReveal.ts`, `game/revealDirector.ts`, `game/revealGate.ts`.

import { signal } from '@preact/signals-core';
import { sessionLastAnswer } from './api/lastAnswer';
import type { SessionStorageLike } from './api/pending';
import { engineReveal, type RevealSurface } from './engine/revealAdapter';
import { AnswerFog } from './game/answerFog';
import { AnswerReveal } from './game/answerReveal';
import type { CameraRig } from './game/camera';
import { fogReading, type FogReading } from './game/fogReading';
import { GestureGate } from './game/inputGate';
import type { Journey } from './game/journey';
import { JourneyStage } from './game/journeyStage';
import type { AnswerStore, LastAnswer } from './game/lastAnswer';
import type { PageApi } from './game/pageStars';
import type { RouteChoice } from './game/routeChoice';
import { answerOpened } from './game/routeSteps';
import { RevealDirector } from './game/revealDirector';
import { RevealGate } from './game/revealGate';
import type { StarStore } from './game/stars';
import type { Vec3 } from './game/vec';
import type { Asking } from './game/asking';
import type { TouchChoice } from './game/touchChoice';
import type { AnswerButtonModel } from './ui/AnswerButton';
import type { FlyModel } from './ui/FlyButton';
import type { FogSwitch } from './ui/Meter';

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

/** The «Лететь» panel of the way a finger chose. */
export function flyModel(choice: TouchChoice): FlyModel {
  return {
    way: choice.way,
    fly: () => {
      choice.fly();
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
  const stage = new JourneyStage(journey, stars);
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
