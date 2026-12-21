// The assembly of the links in the sky (spec F002 1.2, task T28): the show of the ways of one star, the focus the
// threads, the labels, the finger's aim and the engine's close-up read in place of the journey's, and the controls
// that end the show. Like main.ts, it knows every layer and holds no logic.

import { computed, effect, type ReadonlySignal } from '@preact/signals-core';
import { exposeLinks } from '../engine/links/debugLinks';
import type { Asking } from '../game/answer/asking';
import type { RevealDirector } from '../game/answer/revealDirector';
import type { CameraRig } from '../game/camera/camera';
import { LinksShow } from '../game/card/linksShow';
import type { KnowledgeBook } from '../game/card/knowledgeBook';
import { showControls } from '../game/card/showControls';
import { guardFocus, showFocus, type ShowFocus } from '../game/card/showFocus';
import { ShowPress } from '../game/card/showPress';
import type { Journey } from '../game/journey/journey';
import type { Picker } from '../game/journey/controls';
import type { Controls } from '../game/input/input';
import type { WayAim } from '../game/input/wayAim';
import type { WaySky } from '../game/input/wayProjector';
import { linksOff, SkyLinks } from '../game/sky/skyLinks';
import type { StarStore } from '../game/sky/stars';
import type { WaysTurn } from '../game/sky/waysTurn';
import type { Late, ShowSide } from '../game/card/showWiring';

export interface ShowDeps {
  readonly book: KnowledgeBook;
  readonly stars: StarStore;
  readonly journey: Journey;
  readonly camera: CameraRig;
  /** The sky's one turn of ways (the card's): the show goes in and out by it. */
  readonly turn: WaysTurn;
  readonly director: Pick<RevealDirector, 'ready' | 'revealing'>;
  readonly asking: Pick<Asking, 'fieldOpen' | 'windowOpen' | 'closeField' | 'closeAnswer'>;
  readonly late: Late;
}

export interface ShowParts {
  readonly show: LinksShow;
  /** The signals the sky reads in place of the journey's. */
  readonly focus: ShowFocus;
  readonly links: SkyLinks;
  /** What the finger's aim reads: the journey's level, the focus's star and ways. */
  readonly aimSky: WaySky;
  /** What the windows' «Назад» and the ways they list read. */
  readonly side: ShowSide;
  /** Once a frame, right after the card's: the show takes up what the card's turn left. */
  readonly advance: () => void;
  /** Once a frame, after the journey's: the eye keeps out of the star in focus, not the one stood at (BUG-003). */
  readonly guard: () => void;
  /** The gestures with the show's: Escape and the empty sky end it. */
  readonly controls: (inner: Controls, picker: Picker, aim: Pick<WayAim, 'at'>) => Controls;
}

/** «Показать» and «Связи»: every open window is shut before the show begins (clarification 24). */
function showPress(deps: ShowDeps, show: LinksShow): ShowPress {
  const { journey, asking, book, stars, director } = deps;
  return new ShowPress({
    windows: [
      { open: () => journey.card.peek() !== null, close: journey.closeCard.bind(journey) },
      { open: () => asking.fieldOpen.peek(), close: asking.closeField.bind(asking) },
      { open: () => asking.windowOpen.peek(), close: asking.closeAnswer.bind(asking) },
    ],
    begin: (id) => show.begin(id),
    onSky: (id) => stars.get(book.canonicalId(id)) !== undefined,
    hasWays: (id) => (book.view(id)?.ways.length ?? 0) > 0,
    answering: () => director.ready.peek() || director.revealing.peek(),
    open: (id) => {
      journey.openCard(id);
    },
  });
}

/** What the card and the answer, made earlier, call of the show (`Late`). */
function fillLate(deps: ShowDeps, show: LinksShow, windows: ReadonlySignal<boolean>): void {
  const { late } = deps;
  effect(() => {
    late.shownAt.value = show.at.value;
  });
  const press = showPress(deps, show);
  late.show = (id) => press.show(id);
  late.press = (id) => {
    press.press(id);
  };
  late.windows = () => windows.peek();
  // Read under the store's revision: a window that asks it redraws when a batch of stars comes or goes.
  late.onSky = (id) => {
    const revision = deps.stars.revision.value;
    return revision >= 0 && deps.stars.get(deps.book.canonicalId(id)) !== undefined;
  };
  late.revealing = () => deps.director.revealing.peek();
  late.busy = () => show.busy();
}

export function makeShow(deps: ShowDeps): ShowParts {
  const { book, stars, journey, asking } = deps;
  const windows: ReadonlySignal<boolean> = computed(() => asking.fieldOpen.value || asking.windowOpen.value);
  const show = new LinksShow({
    store: stars,
    book,
    camera: journey.framing,
    turn: deps.turn,
    journey,
    windows,
    answer: deps.director,
    gliding: () => deps.camera.gliding,
  });
  const focus = showFocus(show, book, journey);
  const query = new URLSearchParams(window.location.search);
  const links = new SkyLinks(
    {
      store: stars,
      constellations: journey.constellations,
      standingAt: focus.standingAt,
      ways: focus.ways,
      hinted: journey.hinted,
      hiddenBatch: focus.hiddenBatch,
    },
    { off: linksOff(query.get('links'), !import.meta.env.PROD || query.has('debug')) },
  );
  exposeLinks(links, window.location.search);
  fillLate(deps, show, windows);
  return {
    show,
    focus,
    links,
    aimSky: { level: journey.level, standingAt: focus.standingAt, ways: focus.ways },
    side: { ways: focus.ways, show },
    advance: () => {
      show.advance();
    },
    guard: () => {
      guardFocus(journey.framing, stars, focus);
    },
    controls: (inner, picker, aim) => showControls(inner, show, picker, journey, aim),
  };
}
