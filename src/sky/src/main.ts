// The assembly: the only module that knows every layer. It creates the parts, passes each its
// dependencies and starts them (frontend standard, section 4). No logic lives here.

import type { Renderer } from 'three/webgpu';
import { createAtlasApi } from './api/client';
import { sessionPending } from './api/pending';
import { Asking } from './game/asking';
import { CanvasInput } from './engine/canvasInput';
import { browserClock, browserEntropy, browserHaptics } from './engine/device';
import { exposeLinks } from './engine/debugLinks';
import { exposeMemory } from './engine/debugMemory';
import { exposeStarAt } from './engine/debugStars';
import { Engine } from './engine/engine';
import { webGpuRenderer } from './engine/gpu';
import { launchRenderer, type LaunchRefusal } from './engine/launch';
import { requestWebGl, webGlRenderer } from './engine/webgl';
import { Boot } from './game/boot';
import { CameraRig } from './game/camera';
import { CardViews } from './game/cardViews';
import { gameControls } from './game/controls';
import { FrameMeter } from './game/frameStats';
import { Gestures } from './game/input';
import { Journey } from './game/journey';
import { KnowledgeBook } from './game/knowledgeBook';
import { withPageStars } from './game/pageStars';
import type { SkyLabels } from './game/skyLabels';
import { linksOff, SkyLinks } from './game/skyLinks';
import { StarStore } from './game/stars';
import type { SkySnapshot } from './game/model';
import { skyOrbit } from './game/views';
import { chainFor, chooseTier, simpleTierUrl, type FrameChainKind, type QualityTier } from './game/quality';
import { LabelPlacer } from './ui/labelPlacer';
import { errorText, locale } from './ui/locale';
import { watchPageInput } from './engine/pageInput';
import { makeCard, type CardParts } from './makeCard';
import type { MeterModel } from './ui/Meter';
import { mountUi, type UiModel } from './ui/mount';
import type { SkyWindowsModel } from './ui/SkyWindows';

const element = <T extends HTMLElement>(id: string, type: new () => T): T => {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing from index.html`);
  return found;
};

/** Frames drawn back to back by the meter's «замерить». */
const MEASURED_FRAMES = 30;

/**
 * Start the renderer for `tier` and build its shaders (plan F001 1.2, «Запуск»); when it cannot, say which
 * screen the sky ends on, with everything that was made freed. On the PC a renderer that starts and then
 * fails to build its shaders is a WebGPU refusal too; on WebGL 2 it is a failed start.
 */
async function startEngine(
  tier: QualityTier,
  meter: FrameMeter,
  timeGpu: boolean,
  update: (seconds: number) => void,
  requestedChain: string | null,
  /** The simple tier lost its video card after the start. */
  lost: () => void,
): Promise<Engine | LaunchRefusal> {
  const canvas = element('sky', HTMLCanvasElement);
  // The full tier draws `hdr`; the simple tier's chain is chosen from the context it was given.
  let chain: FrameChainKind = 'hdr';
  // The simple tier's context: the meter waits on a fence in it where it has no time queries (T51).
  let gl: WebGL2RenderingContext | null = null;
  let timed = timeGpu;
  const launched = await launchRenderer<GPUDevice, Renderer, WebGL2RenderingContext>(tier, {
    gpu: () => ('gpu' in navigator ? navigator.gpu : undefined),
    webGl: () => requestWebGl<WebGL2RenderingContext>(canvas),
    fullRenderer: (device) => webGpuRenderer(canvas, device, timeGpu),
    // Time queries only with the meter open: unread, they would only fill the pool.
    simpleRenderer: (grant) => {
      chain = chainFor(grant, { requested: requestedChain, development: !import.meta.env.PROD });
      console.info(`The simple tier draws the ${chain} frame chain`);
      gl = grant.context;
      timed = timeGpu && grant.timer;
      return webGlRenderer(canvas, grant, { chain, timeGpu });
    },
  });
  if (!launched.ok) return launched.phase;
  let engine: Engine | null = null;
  try {
    engine = Engine.create(
      canvas,
      { tier, renderer: launched.renderer, device: launched.device, timeGpu: timed, chain, gl },
      {
        update,
        frameStarted: (at) => {
          meter.frame(at);
        },
        reportFrame: (stats) => {
          meter.report(stats);
        },
        lost,
      },
    );
    await engine.prepare();
    exposeMemory(launched.renderer, window.location.search);
    return engine;
  } catch (error: unknown) {
    console.error('The renderer failed to start:', error);
    engine?.dispose();
    return tier === 'full' ? 'gpu-refused' : 'failed';
  }
}

/** The game's parts, made before the renderer so that the first frame already has a camera. */
function makeGame(book: KnowledgeBook): {
  stars: StarStore;
  camera: CameraRig;
  journey: Journey;
  labels: SkyLabels;
  placer: LabelPlacer;
  asking: Asking;
  links: SkyLinks;
  card: CardParts;
} {
  const stars = new StarStore();
  const camera = new CameraRig(skyOrbit([]));
  const journey = new Journey(book, stars, camera, browserHaptics);
  const query = new URLSearchParams(window.location.search);
  const card = makeCard(book, journey, query.has('dry'));
  const off = linksOff(query.get('links'), !import.meta.env.PROD || query.has('debug'));
  const links = new SkyLinks(
    {
      store: stars,
      constellations: journey.constellations,
      standingAt: journey.standingAt,
      ways: journey.ways,
      hinted: journey.hinted,
    },
    { off },
  );
  exposeLinks(links, window.location.search);
  const labels = card.labels(stars);
  const asking = new Asking(
    book,
    browserClock,
    sessionPending(window.sessionStorage, query.has('dry')),
    journey,
    browserEntropy,
  );
  return { stars, camera, journey, labels, placer: new LabelPlacer(), asking, links, card };
}

/** Draw the frames of the meter's «замерить» and say so if the browser cannot. */
function measureNow(meter: FrameMeter): void {
  meter.measure().catch((error: unknown) => {
    console.warn('The frame could not be measured:', error);
  });
}

/** What the meter panel reads and calls. */
function meterModel(meter: FrameMeter): MeterModel {
  return {
    stats: meter.stats,
    measurement: meter.measurement,
    steady: meter.steady,
    drawn: meter.drawn,
    firstFrame: meter.firstFrame,
    light: meter.light,
    measure: () => {
      measureNow(meter);
    },
    startSteady: () => {
      meter.startSteady();
    },
    toggleLight: () => {
      meter.toggleLight();
    },
  };
}

/** What the top line, the buttons at the star and the card window read and call. */
function skyWindows(book: KnowledgeBook, game: ReturnType<typeof makeGame>): SkyWindowsModel {
  return {
    journey: game.journey,
    card: new CardViews(book, game.journey.card).state,
    starName: (id) => game.stars.get(id)?.name,
    resetView: () => {
      game.camera.resetView();
    },
    cardDeps: game.card.window,
  };
}

/** Hand the canvas's input to the game and the game's world to the engine. */
function play(engine: Engine, game: ReturnType<typeof makeGame>, gestures: Gestures): void {
  const { stars, camera, journey, placer, links } = game;
  engine.show({
    stars,
    eye: camera.eye,
    target: camera.target,
    traveller: journey.traveller,
    travellerShown: () => journey.travellerShown,
    standing: () => journey.standingAt.peek(),
    links: () => links.set.peek(),
    glow: links.glow,
    loaders: game.card.loaders,
    waysTurn: game.card.sky.turn,
  });
  placer.attach(engine);
  exposeStarAt({ projector: engine, stars }, window.location.search);
  engine.onFrame(() => {
    placer.place();
  });
  // Lives as long as the page.
  new CanvasInput(element('sky', HTMLCanvasElement), gestures);
}

/** What the windows need to label the sky and to draw the game's own cursor. */
function labelModel(
  game: ReturnType<typeof makeGame>,
): Pick<UiModel, 'canvas' | 'plate' | 'starLabels' | 'areas' | 'onWay' | 'placer'> {
  const { labels, placer } = game;
  return {
    canvas: element('sky', HTMLCanvasElement),
    plate: labels.plate,
    starLabels: labels.starLabels,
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
  parts.meter.attach(() => engine.measureFrame(MEASURED_FRAMES), {
    drawn: () => engine.drawn,
    setLight: (on) => {
      engine.setLight(on);
    },
  });
  parts.boot.graphicsReady(engine.tier);
  parts.game.card.resume(); // the line of messages is up now: a writing found by a note can be told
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
  book: KnowledgeBook,
  boot: Boot,
  meter: FrameMeter,
  game: ReturnType<typeof makeGame>,
  query: URLSearchParams,
): void {
  mountUi(element('overlay', HTMLDivElement), {
    phase: boot.phase,
    simpleHref: simpleTierUrl(window.location.search),
    reload: () => {
      window.location.reload();
    },
    tier: boot.tier,
    problem: boot.problem,
    notices: game.card.notices,
    question: game.asking,
    dryRun: query.has('dry'),
    meter: query.has('meter') || query.has('debug') ? meterModel(meter) : null,
    sky: skyWindows(book, game),
    ...labelModel(game),
  });
}

/** The screen for a sky that did not start. */
function refuse(boot: Boot, phase: LaunchRefusal): void {
  if (phase === 'gpu-refused') boot.graphicsRefused();
  else if (phase === 'no-3d') boot.graphicsMissing();
  else boot.graphicsFailed();
}

/** The frame meter; its quiet run starts over on any touch of the page. */
function watchedMeter(): FrameMeter {
  const meter = new FrameMeter();
  watchPageInput(window, () => {
    meter.interrupt();
  });
  return meter;
}

async function main(): Promise<void> {
  const query = new URLSearchParams(window.location.search);
  const api = createAtlasApi({
    dryRun: query.has('dry'),
    fetch: window.fetch.bind(window),
    texts: { ...locale.api, forCode: errorText },
  });
  const boot = new Boot(api, browserClock);
  const meter = watchedMeter();
  // Stars an unkept answer made are flown to and left on the page only (BUG-017). One wrapped port for all:
  // Asking, the journey and the card read and write through the book over it.
  const book = new KnowledgeBook(withPageStars(api));
  const game = makeGame(book);
  const gestures = new Gestures(
    // A name drawn over the sky is its star's (BUG-016): it is looked for first.
    gameControls(game.journey, game.camera, {
      pick: (x, y) => game.placer.nameAt(x, y, game.journey.hinted.value) ?? engine?.pick(x, y) ?? null,
    }),
  );
  let engine: Engine | null = null;
  mountWindows(book, boot, meter, game, query);
  const skyLoaded = boot.loadSky();
  const choice = chooseTier({ secureContext: window.isSecureContext, requested: query.get('tier') });
  console.info(`The sky draws in the ${choice.tier} tier: ${choice.reason}`);
  const started = await startEngine(
    choice.tier,
    meter,
    query.has('meter') || query.has('debug'),
    (seconds) => {
      if (engine !== null) game.journey.fit(engine.aspect);
      game.card.sky.advance(seconds);
      game.journey.update(seconds);
      game.links.advance(seconds);
      gestures.tick(performance.now());
    },
    query.get('chain'),
    () => {
      boot.graphicsLost();
    },
  );
  if (typeof started === 'string') {
    refuse(boot, started);
    return;
  }
  engine = started;
  begin(engine, { boot, meter, game, gestures });
  await skyLoaded;
  const sky = boot.sky.value;
  game.journey.fit(engine.aspect);
  if (sky !== null) await enterSky(game, sky);
}

main().catch((error: unknown) => {
  console.error('The sky failed to start:', error);
});
