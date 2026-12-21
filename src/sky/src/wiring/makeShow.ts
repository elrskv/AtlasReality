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
import { showFocus, type ShowFocus } from '../game/card/showFocus';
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
  readonly asking: Pick<Asking, 'fieldOpen' | 'windowOpen'>;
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
  /** The gestures with the show's: Escape and the empty sky end it. */
  readonly controls: (inner: Controls, picker: Picker, aim: Pick<WayAim, 'at'>) => Controls;
}

export function makeShow(deps: ShowDeps): ShowParts {
  const { book, stars, journey, asking, late } = deps;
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
  effect(() => {
    late.shownAt.value = show.at.value;
  });
  late.show = (id) => {
    show.begin(id);
  };
  late.windows = () => windows.peek();
  late.revealing = () => deps.director.revealing.peek();
  late.busy = () => show.busy();
  return {
    show,
    focus,
    links,
    aimSky: { level: journey.level, standingAt: focus.standingAt, ways: focus.ways },
    side: { ways: focus.ways, show },
    advance: () => {
      show.advance();
    },
    controls: (inner, picker, aim) => showControls(inner, show, picker, journey, aim),
  };
}
