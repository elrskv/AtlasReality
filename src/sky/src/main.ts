// The assembly: the only module that knows every layer. It creates the parts, passes each its
// dependencies and starts them (frontend standard, section 4). No logic lives here.

import { createAtlasApi } from './api/client';
import { sessionPending } from './api/pending';
import { Asking } from './game/asking';
import { CanvasInput } from './engine/canvasInput';
import { browserClock, browserHaptics } from './engine/device';
import { Engine } from './engine/engine';
import { requestGpu } from './engine/gpu';
import { Boot } from './game/boot';
import { CameraRig } from './game/camera';
import { CardViews } from './game/cardViews';
import { gameControls } from './game/controls';
import { FrameMeter } from './game/frameStats';
import { Gestures } from './game/input';
import { Journey } from './game/journey';
import { SkyLabels } from './game/skyLabels';
import type { AtlasApi } from './game/ports';
import { StarStore } from './game/stars';
import type { SkySnapshot } from './game/model';
import { skyOrbit } from './game/views';
import { tierFor, type QualityTier } from './game/quality';
import { LabelPlacer } from './ui/labelPlacer';
import { errorText, locale } from './ui/locale';
import { mountUi, type UiModel } from './ui/mount';
import type { SkyWindowsModel } from './ui/SkyWindows';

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
  device: GPUDevice | null,
  meter: FrameMeter,
  timeGpu: boolean,
  update: (seconds: number) => void,
): Promise<Engine | null> {
  let engine: Engine | null = null;
  try {
    engine = await Engine.create(
      element('sky', HTMLCanvasElement),
      { tier, device, timeGpu },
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
function makeGame(api: AtlasApi): {
  stars: StarStore;
  camera: CameraRig;
  journey: Journey;
  labels: SkyLabels;
  placer: LabelPlacer;
  asking: Asking;
} {
  const stars = new StarStore();
  const camera = new CameraRig(skyOrbit([]));
  const journey = new Journey(api, stars, camera, browserHaptics);
  const labels = new SkyLabels(journey, stars);
  const asking = new Asking(api, browserClock, sessionPending(window.sessionStorage), journey);
  return { stars, camera, journey, labels, placer: new LabelPlacer(), asking };
}

/** Draw the frames of the meter's «замерить» and say so if the browser cannot. */
function measureNow(meter: FrameMeter): void {
  meter.measure().catch((error: unknown) => {
    console.warn('The frame could not be measured:', error);
  });
}

/** What the top line, the buttons at the star and the card window read and call. */
function skyWindows(api: AtlasApi, game: ReturnType<typeof makeGame>): SkyWindowsModel {
  return {
    journey: game.journey,
    card: new CardViews(api, game.journey.card, game.journey.knowledge).state,
    starName: (id) => game.stars.get(id)?.name,
    resetView: () => {
      game.camera.resetView();
    },
  };
}

/** Hand the canvas's input to the game and the game's world to the engine. */
function play(engine: Engine, game: ReturnType<typeof makeGame>, gestures: Gestures): void {
  const { stars, camera, journey, placer } = game;
  engine.show({
    stars,
    eye: camera.eye,
    target: camera.target,
    traveller: journey.traveller,
    travellerShown: () => journey.travellerShown,
    standing: () => journey.standingAt.peek(),
  });
  placer.attach(engine);
  engine.onFrame(() => {
    placer.place();
  });
  // Lives as long as the page.
  new CanvasInput(element('sky', HTMLCanvasElement), gestures);
}

/** What the windows need to label the sky and to draw the game's own cursor. */
function labelModel(
  game: ReturnType<typeof makeGame>,
): Pick<UiModel, 'canvas' | 'plate' | 'areas' | 'onWay' | 'placer'> {
  const { labels, placer } = game;
  return {
    canvas: element('sky', HTMLCanvasElement),
    plate: labels.plate,
    areas: labels.areas,
    onWay: labels.onWay,
    placer,
  };
}

/** The renderer is ready: connect the meter, show the world, start the frames. */
function begin(
  engine: Engine,
  parts: { boot: Boot; meter: FrameMeter; game: ReturnType<typeof makeGame>; gestures: Gestures },
): void {
  parts.meter.attach(() => engine.measureFrame(MEASURED_FRAMES));
  parts.boot.graphicsReady(engine.tier);
  play(engine, parts.game, parts.gestures);
  engine.start();
}

/** Show the author's sky and take up a question the page was reloaded on. */
async function enterSky(game: ReturnType<typeof makeGame>, sky: SkySnapshot): Promise<void> {
  game.journey.enter(sky);
  await game.asking.start(sky);
}

/** Put the windows over the canvas: they read the game's signals and call its actions. */
function mountWindows(
  api: AtlasApi,
  boot: Boot,
  meter: FrameMeter,
  game: ReturnType<typeof makeGame>,
  query: URLSearchParams,
): void {
  mountUi(element('overlay', HTMLDivElement), {
    phase: boot.phase,
    tier: boot.tier,
    frameStats: meter.stats,
    measurement: meter.measurement,
    measure: () => {
      measureNow(meter);
    },
    problem: boot.problem,
    notice: game.journey.notice,
    dismissNotice: game.journey.dismissNotice.bind(game.journey),
    question: game.asking,
    showMeter: query.has('meter'),
    sky: skyWindows(api, game),
    ...labelModel(game),
  });
}

async function main(): Promise<void> {
  const query = new URLSearchParams(window.location.search);
  const api = createAtlasApi({
    dryRun: query.has('dry'),
    fetch: window.fetch.bind(window),
    texts: { ...locale.api, forCode: errorText },
  });
  const boot = new Boot(api, browserClock);
  const meter = new FrameMeter();
  const game = makeGame(api);
  const gestures = new Gestures(
    gameControls(game.journey, game.camera, { pick: (x, y) => engine?.pick(x, y) ?? null }),
  );
  let engine: Engine | null = null;
  mountWindows(api, boot, meter, game, query);
  const skyLoaded = boot.loadSky();
  const tier = tierFor(query.get('tier'), import.meta.env.PROD);
  // WebGPU only (ADR 0006, addendum 1): without an adapter and a device the sky shows its message.
  const gpu = tier === 'full' ? await requestGpu('gpu' in navigator ? navigator.gpu : undefined) : null;
  if (gpu?.ok === false) {
    console.warn('WebGPU did not start:', gpu.reason);
    boot.graphicsUnsupported();
    return;
  }
  const device = gpu?.ok === true ? gpu.device : null;
  engine = await startEngine(tier, device, meter, query.has('meter'), (seconds) => {
    if (engine !== null) game.journey.fit(engine.aspect);
    game.journey.update(seconds);
    gestures.tick(performance.now());
  });
  if (engine === null) {
    boot.graphicsFailed();
    return;
  }
  begin(engine, { boot, meter, game, gestures });
  await skyLoaded;
  const sky = boot.sky.value;
  game.journey.fit(engine.aspect);
  if (sky !== null) await enterSky(game, sky);
}

main().catch((error: unknown) => {
  console.error('The sky failed to start:', error);
});
