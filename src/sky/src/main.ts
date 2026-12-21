// The assembly: the only module that knows every layer. It creates the parts, passes each its
// dependencies and starts them (frontend standard, section 4). No logic lives here.

import { createAtlasApi } from './api/client';
import { sessionPending } from './api/pending';
import { Asking } from './game/answer/asking';
import { CanvasInput } from './engine/platform/canvasInput';
import { browserClock, browserEntropy, browserHaptics } from './engine/platform/device';
import { exposeStarAt } from './engine/stars/debugStars';
import type { Engine } from './engine/scene/engine';
import type { LaunchRefusal } from './engine/platform/launch';
import { Boot } from './game/core/boot';
import { CameraRig } from './game/camera/camera';
import { CardViews } from './game/card/cardViews';
import { gameControls } from './game/journey/controls';
import { FrameMeter } from './game/meter/frameStats';
import { Gestures } from './game/input/input';
import { Journey } from './game/journey/journey';
import { KnowledgeBook } from './game/card/knowledgeBook';
import { withPageStars } from './game/journey/pageStars';
import type { RouteChoice } from './game/sky/routeChoice';
import { watchFlights } from './game/sky/routeSteps';
import { gatedJourney } from './wiring/gatedJourney';
import { answerButton, makeAnswer, storageOf, type AnswerAssembly } from './wiring/makeAnswer';
import type { PageApi } from './game/journey/pageStars';
import { exposeAtlasFog } from './engine/scene/debugFog';
import { meterModel, layerDensities, sameLayers } from './wiring/makeMeter';
import type { LayerDensity } from './ui/meter/Meter';
import { signal } from '@preact/signals-core';
import type { SkyLabels } from './game/labels/skyLabels';
import type { WayAim } from './game/input/wayAim';
import { StarStore } from './game/sky/stars';
import type { SkySnapshot } from './game/core/model';
import { skyOrbit } from './game/camera/views';
import { chooseTier, simpleTierUrl } from './game/core/quality';
import { LabelPlacer } from './ui/sky/labelPlacer';
import { errorText, locale } from './ui/locales/locale';
import { watchPageInput } from './engine/platform/pageInput';
import { makeCard, type CardParts } from './wiring/makeCard';
import { makeAim, makeRouteChoice } from './wiring/makeRoute';
import { makeShow, type ShowParts } from './wiring/makeShow';
import { lateParts } from './game/card/showWiring';
import { startEngine } from './wiring/startEngine';
import { mountUi, type UiModel } from './ui/shell/mount';
import type { SkyWindowsModel } from './ui/card/SkyWindows';

const element = <T extends HTMLElement>(id: string, type: new () => T): T => {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing from index.html`);
  return found;
};

/** Frames drawn back to back by the meter's «замерить». */
const MEASURED_FRAMES = 30;

/** The page's address options (`?dry`, `?meter`, `?tier`…), read once. */
const query = new URLSearchParams(window.location.search);

/** The size and density of each layer of the frame, for the meter's panel. */
const layers = signal<readonly LayerDensity[]>([]);

/** The game's parts, made before the renderer so that the first frame already has a camera. */
interface Game {
  stars: StarStore;
  camera: CameraRig;
  journey: Journey;
  labels: SkyLabels;
  placer: LabelPlacer;
  asking: Asking;
  /** The links in the sky: the show, its focus, the threads. */
  show: ShowParts;
  card: CardParts;
  /** The route the author walks: «Дальше по маршруту» and the labels read it; `restore` it once the sky is read. */
  route: RouteChoice;
  /** The way a finger names by a thread (scheme 1). */
  aim: WayAim;
  /** The reveal of an answer: the director, the gate, the fog. */
  answer: AnswerAssembly;
}

function makeGame(book: KnowledgeBook, page: PageApi, engine: () => Engine | null): Game {
  const stars = new StarStore();
  const camera = new CameraRig(skyOrbit([]));
  const route = makeRouteChoice(query.has('dry'));
  const journey = new Journey(book, stars, camera, browserHaptics, route);
  watchFlights(route, journey); // lives as long as the page
  const late = lateParts(); // the card and the answer are made before the show they call; makeShow fills it in
  const card = makeCard(book, journey, query.has('dry'), route, late);
  const answer = makeAnswer({
    busy: () => late.busy(),
    api: page,
    stars,
    journey,
    camera,
    route,
    surface: () => engine()?.reveal ?? null,
    storage: storageOf(),
    dry: query.has('dry'),
    debug: query.has('debug'),
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  // The director is asking's stage: the answer is laid by it and the transfer opens its route (`answerOpened`).
  const pending = sessionPending(window.sessionStorage, query.has('dry'));
  const asking = new Asking(book, browserClock, pending, answer.director, browserEntropy);
  const { director } = answer;
  const show = makeShow({ book, stars, journey, camera, turn: card.sky.turn, director, asking, late });
  const aim = makeAim(show.aimSky, stars, engine);
  return {
    stars,
    camera,
    journey,
    labels: card.labels(stars, show.focus),
    placer: new LabelPlacer(),
    asking,
    show,
    card,
    route,
    aim,
    answer,
  };
}

/** What the top line, the buttons at the star and the card window read and call. */
function skyWindows(book: KnowledgeBook, game: ReturnType<typeof makeGame>): SkyWindowsModel {
  return {
    // The buttons do nothing while the answer reveals itself: only a skip acts (the input gate).
    journey: gatedJourney(game.journey, game.answer.gate, game.show.side),
    card: new CardViews(book, game.journey.card).state,
    starName: (id) => game.stars.get(id)?.name,
    resetView: () => {
      if (game.answer.gate.input('button') === 'pass') game.camera.resetView();
    },
    cardDeps: game.card.window,
  };
}

/** Hand the canvas's input to the game and the game's world to the engine. */
function play(engine: Engine, game: ReturnType<typeof makeGame>, gestures: Gestures): void {
  const { stars, camera, journey, placer, show } = game;
  engine.show({
    stars,
    eye: camera.eye,
    target: camera.target,
    traveller: journey.traveller,
    travellerShown: () => journey.travellerShown,
    standing: () => show.focus.standingAt.peek(), // the star shown, else the one stood at
    links: () => show.links.set.peek(),
    glow: show.links.glow,
    lit: () => show.focus.lit.peek(),
    loaders: game.card.loaders,
    waysTurn: game.card.sky.turn,
  });
  placer.attach(engine);
  exposeStarAt({ projector: engine, stars }, window.location.search);
  exposeAtlasFog(game.answer.reading, window.location.search);
  // The panel's layers are read only when the meter is on: nothing is built per frame for the others.
  const query = new URLSearchParams(window.location.search);
  const metered = query.has('meter') || query.has('debug');
  engine.onFrame(() => {
    placer.place();
    if (!metered) return;
    // The panel's layers redraw only when a buffer changed.
    const now = layerDensities(engine.layers);
    if (!sameLayers(layers.peek(), now)) layers.value = now;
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
  // The answer of a reload that was not shown to the end is veiled before its stars are first drawn.
  await game.answer.director.prepare(sky);
  game.journey.enter(sky);
  // The sky is read: the route kept by a reload is taken if its question and step are still on the sky.
  game.route.restore(sky.constellations);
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
    answerButton: answerButton(game.asking),
    answerReady: game.asking.ready,
    dryRun: query.has('dry'),
    meter: query.has('meter') || query.has('debug') ? meterModel(meter, game.answer.fogSwitch, layers) : null,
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

/** The hand's gestures: what they do in the game, and what the reveal of an answer lets through. */
function makeGestures(game: Game, engine: () => Engine | null): Gestures {
  const picker = {
    // A name drawn over the sky is its star's (BUG-016): it is looked for first.
    pick: (x: number, y: number) => {
      const id = game.placer.nameAt(x, y, game.journey.hinted.value) ?? engine()?.pick(x, y) ?? null;
      // A star the fog has not reached is not there to be named or flown to.
      return id !== null && game.stars.isHidden(id) ? null : id;
    },
  };
  const controls = gameControls(game.journey, game.camera, picker, game.aim);
  // Escape and a tap on the empty sky end a links show; everything else is the game's.
  return new Gestures(game.show.controls(controls, picker, game.aim), game.answer.gestures);
}

/** One frame of the game; the order matters. */
function frameStep(game: Game, gestures: Gestures, engine: () => Engine | null): (seconds: number) => void {
  return (seconds) => {
    const drawn = engine();
    if (drawn !== null) game.journey.fit(drawn.aspect);
    game.card.advance(seconds);
    game.show.advance(); // after the card's turn: a swap it left waiting starts here
    game.answer.director.advance(seconds);
    game.card.feed(); // after the director: a held answer that gathers this frame holds the author
    game.journey.update(seconds);
    game.show.guard(); // after the journey's: the eye keeps out of the star shown (BUG-003)
    game.show.links.advance(seconds);
    gestures.tick(performance.now());
  };
}

async function main(): Promise<void> {
  const api = createAtlasApi({
    dryRun: query.has('dry'),
    fetch: window.fetch.bind(window),
    texts: { ...locale.api, forCode: errorText },
  });
  const boot = new Boot(api, browserClock);
  const meter = watchedMeter();
  // Stars an unkept answer made are flown to and left on the page only (BUG-017). One wrapped port for all:
  // Asking, the journey and the card read and write through the book over it.
  const page = withPageStars(api);
  const book = new KnowledgeBook(page);
  let engine: Engine | null = null;
  const game = makeGame(book, page, () => engine);
  const gestures = makeGestures(game, () => engine);
  mountWindows(book, boot, meter, game, query);
  const skyLoaded = boot.loadSky();
  const choice = chooseTier({ secureContext: window.isSecureContext, requested: query.get('tier') });
  console.info(`The sky draws in the ${choice.tier} tier: ${choice.reason}`);
  const started = await startEngine({
    canvas: element('sky', HTMLCanvasElement),
    tier: choice.tier,
    meter,
    timeGpu: query.has('meter') || query.has('debug'),
    update: frameStep(game, gestures, () => engine),
    requestedChain: query.get('chain'),
    lost: () => {
      boot.graphicsLost();
      game.card.lost();
    },
    note: console.info.bind(console),
  });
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
