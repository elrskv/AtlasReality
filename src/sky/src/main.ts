// The assembly: the only module that knows every layer. It creates the parts, passes each its
// dependencies and starts them (frontend standard, section 4). No logic lives here.

import { createAtlasApi } from './api/client';
import { detectAbilities } from './engine/abilities';
import { CanvasInput } from './engine/canvasInput';
import { browserClock, browserHaptics } from './engine/device';
import { Engine } from './engine/engine';
import { Boot } from './game/boot';
import { CameraRig } from './game/camera';
import { gameControls } from './game/controls';
import { FrameMeter } from './game/frameStats';
import { Gestures } from './game/input';
import { Journey } from './game/journey';
import type { AtlasApi } from './game/ports';
import { StarStore } from './game/stars';
import { skyOrbit } from './game/views';
import { chooseTier, type QualityTier } from './game/quality';
import { mountUi } from './ui/mount';

const element = <T extends HTMLElement>(id: string, type: new () => T): T => {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing from index.html`);
  return found;
};

/** Frames drawn back to back by the meter's «замерить». */
const MEASURED_FRAMES = 30;

/** Create the renderer and build its shaders; on failure free what was made and return `null`. */
async function startEngine(
  tier: QualityTier,
  meter: FrameMeter,
  timeGpu: boolean,
  update: (seconds: number) => void,
): Promise<Engine | null> {
  let engine: Engine | null = null;
  try {
    engine = await Engine.create(
      element('sky', HTMLCanvasElement),
      { tier, timeGpu },
      {
        update,
        reportFrame: (stats) => {
          meter.report(stats);
        },
      },
    );
    await engine.prepare();
    return engine;
  } catch (error: unknown) {
    console.error('The renderer failed to start:', error);
    engine?.dispose();
    return null;
  }
}

/** The game's parts, made before the renderer so that the first frame already has a camera. */
function makeGame(api: AtlasApi): { stars: StarStore; camera: CameraRig; journey: Journey } {
  const stars = new StarStore();
  const camera = new CameraRig(skyOrbit([]));
  const journey = new Journey(api, stars, camera, browserHaptics);
  return { stars, camera, journey };
}

/** Hand the canvas's input to the game and the game's world to the engine. */
function play(engine: Engine, game: ReturnType<typeof makeGame>, gestures: Gestures): void {
  const { stars, camera, journey } = game;
  engine.show({
    stars,
    eye: camera.eye,
    target: camera.target,
    traveller: journey.traveller,
    travellerShown: () => journey.travellerShown,
  });
  // Lives as long as the page.
  new CanvasInput(element('sky', HTMLCanvasElement), gestures);
}

async function main(): Promise<void> {
  const query = new URLSearchParams(window.location.search);
  const api = createAtlasApi({ dryRun: query.has('dry'), fetch: window.fetch.bind(window) });
  const boot = new Boot(api, browserClock);
  const meter = new FrameMeter();
  const game = makeGame(api);
  const gestures = new Gestures(
    gameControls(game.journey, game.camera, { pick: (x, y) => engine?.pick(x, y) ?? null }),
  );
  let engine: Engine | null = null;

  mountUi(element('overlay', HTMLDivElement), {
    phase: boot.phase,
    tier: boot.tier,
    frameStats: meter.stats,
    measurement: meter.measurement,
    measure: () => {
      meter.measure().catch((error: unknown) => {
        console.warn('The frame could not be measured:', error);
      });
    },
    problem: boot.problem,
    notice: game.journey.notice,
    dismissNotice: game.journey.dismissNotice.bind(game.journey),
    showMeter: query.has('meter'),
  });

  const skyLoaded = boot.loadSky();
  const choice = chooseTier(query.get('tier'), await detectAbilities());
  if (!choice.supported) {
    boot.graphicsUnsupported();
    return;
  }
  engine = await startEngine(choice.tier, meter, query.has('meter'), (seconds) => {
    if (engine !== null) game.journey.fit(engine.aspect);
    game.journey.update(seconds);
    gestures.tick(performance.now());
  });
  if (engine === null) {
    boot.graphicsFailed();
    return;
  }
  const started = engine;
  meter.attach(() => started.measureFrame(MEASURED_FRAMES));
  boot.graphicsReady(started.tier);
  play(started, game, gestures);
  started.start();
  await skyLoaded;
  const sky = boot.sky.value;
  game.journey.fit(started.aspect);
  if (sky !== null) game.journey.enter(sky);
}

main().catch((error: unknown) => {
  console.error('The sky failed to start:', error);
});
