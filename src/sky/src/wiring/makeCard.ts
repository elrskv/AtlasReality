// The assembly of the card (spec F002, task T11): the writing machine, the watch over the checks, the rings,
// the messages and the sky's reaction, each given what it needs. Like main.ts, it is a place that knows every
// layer and holds no logic.

import { effect } from '@preact/signals-core';
import { browserNotes, browserTab } from '../api/browserCard';
import { browserCardBuzz, browserFieldFocus, browserPageSight } from '../engine/card/cardDevice';
import { browserClock } from '../engine/platform/device';
import { AuthorState } from '../game/card/authorState';
import { CardActions } from '../game/card/cardActions';
import { CardSky } from '../game/card/cardSky';
import { CardWatch } from '../game/card/cardWatch';
import { CardWriting } from '../game/card/cardWriting';
import type { Journey } from '../game/journey/journey';
import type { KnowledgeBook } from '../game/card/knowledgeBook';
import { CardLoaders } from '../game/card/loaderPose';
import { Notices } from '../game/card/notices';
import { Outcomes } from '../game/card/outcomes';
import { wayMark } from '../game/card/proposed';
import type { ShowFocus } from '../game/card/showFocus';
import type { Late } from '../game/card/showWiring';
import type { WritingTexts } from '../game/card/writingTypes';
import type { KnowledgeId } from '../game/core/model';
import type { RouteChoice } from '../game/sky/routeChoice';
import { SkyLabels } from '../game/labels/skyLabels';
import type { StarStore } from '../game/sky/stars';
import type { CardDeps } from '../ui/card/CardWindow';
import { locale } from '../ui/locales/locale';
import type { NoticeModel } from '../ui/shell/NoticeLine';

/** What the rest of the assembly takes from the card. */
export interface CardParts {
  /** The sky's reaction: the turn of the ways and the second line under the names. */
  readonly sky: CardSky;
  /** Once a frame: the sky's reaction moves on. */
  readonly advance: (seconds: number) => void;
  /** Once a frame, after the director: the author's state is fed, a reveal begun this frame included. */
  readonly feed: () => void;
  /** The video card is lost: the author's state stops waiting for frames. */
  readonly lost: () => void;
  /** The rings of the writings in progress, drawn by the engine. */
  readonly loaders: CardLoaders;
  /** What the line of messages reads and calls: the flights' messages and those about the cards. */
  readonly notices: NoticeModel;
  /** What the card window needs to write. */
  readonly window: CardDeps;
  /** The labels of the sky, with the second lines of the card; they follow the show's focus (T28). */
  readonly labels: (stars: StarStore, focus: ShowFocus) => SkyLabels;
  /**
   * Look for the writings the notes of this browser hold (a reload during a writing). Called once the sky is up:
   * an outcome found earlier would spend its 8 s of message before the line of messages can show it.
   */
  readonly resume: () => void;
}

/** The messages about the end of a writing; one line with the flights' messages: the newest is on it. */
function makeNotices(book: KnowledgeBook, journey: Journey, author: AuthorState, late: Late): Notices {
  const { strings } = locale;
  const open = (id: KnowledgeId): void => {
    journey.openCard(id);
  };
  return new Notices({
    clock: browserClock,
    blocked: author.blocked,
    open,
    show: (id) => {
      late.press(id);
    },
    same: (a, b) => book.canonicalId(a) === book.canonicalId(b),
    texts: {
      written: strings.noticeWritten,
      extended: strings.noticeExtended,
      failed: strings.noticeFailed,
      moreFailed: strings.noticeMoreFailed,
      linksFound: strings.noticeLinksFound,
      linksFailed: strings.noticeLinksFailed,
      linksOnlyNew: strings.noticeLinksOnlyNew,
    },
    beforeShow: () => {
      journey.dismissNotice();
    },
  });
}

/** Whether the author is free: a flight, a reveal, a card window, the question field or the answer window stop it. */
function makeAuthor(journey: Journey, late: Late): AuthorState {
  return new AuthorState({
    flying: () => journey.flying,
    revealing: () => late.revealing(),
    windowOpen: () => journey.card.peek() !== null || late.windows(),
    field: browserFieldFocus,
    sight: browserPageSight,
  });
}

/** What the card does once a frame, and when the frames stop for good. */
function frames(
  sky: CardSky,
  author: AuthorState,
  journey: Journey,
  late: Late,
): Pick<CardParts, 'advance' | 'feed' | 'lost'> {
  return {
    advance: (seconds) => {
      sky.advance(seconds);
    },
    feed: () => {
      author.feed(journey.flying, late.revealing());
    },
    // No frame comes after the loss: nothing flies, the line of messages must not stay blocked.
    lost: () => {
      author.lose();
    },
  };
}

/** Who decides what the author sees at the end of a writing (plan F002 1.2, decision 1). */
function makeOutcomes(
  book: KnowledgeBook,
  journey: Journey,
  author: AuthorState,
  notices: Notices,
  late: Late,
): Outcomes {
  const open = (id: KnowledgeId): void => {
    journey.openCard(id);
  };
  return new Outcomes({
    author,
    opened: journey.card,
    same: (a, b) => book.canonicalId(a) === book.canonicalId(b),
    sight: browserPageSight,
    buzz: browserCardBuzz,
    notices,
    open,
    show: (id) => late.show(id),
  });
}

function noticeModel(journey: Journey, notices: Notices, author: AuthorState): NoticeModel {
  return {
    notice: journey.notice,
    dismiss: journey.dismissNotice.bind(journey),
    card: notices.current,
    act: notices.act.bind(notices),
    blocked: author.blocked,
    dismissCard: notices.dismiss.bind(notices),
  };
}

/** The labels follow the journey's signals and the second lines of the card. */
function skyLabels(
  journey: Journey,
  sky: CardSky,
  stars: StarStore,
  choice: RouteChoice,
  focus: ShowFocus,
): SkyLabels {
  return new SkyLabels(
    {
      choice,
      knowledge: focus.knowledge,
      constellations: journey.constellations,
      hinted: journey.hinted,
      hintedArea: journey.hintedArea,
      level: journey.level,
      standingAt: focus.standingAt,
      cameFrom: focus.cameFrom,
      ways: focus.ways,
      notes: sky.notes,
      marks: wayMark,
      waysOf: focus.knowledge,
    },
    stars,
  );
}

/** Runs `stops` when the page ends; a page kept for the back button (`persisted`) comes alive again, its schedules go on. */
function stopAtPageEnd(...stops: (() => void)[]): void {
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    for (const stop of stops) stop();
  });
}

/** What the card window reads and the presses it hands on; each press shuts the window first (clarification 22). */
function makeWindow(
  book: KnowledgeBook,
  journey: Journey,
  writing: CardWriting,
  author: AuthorState,
  late: Late,
): CardDeps {
  const actions = new CardActions({
    close: () => {
      journey.closeCard();
    },
    view: (id) => book.view(id),
    writing,
    propose: (id) => writing.links(id),
    show: (id) => {
      late.show(id);
    },
  });
  return {
    writing,
    actions,
    savedBaseOf: (id) => book.savedBaseOf(id),
    now: () => browserClock.now(),
    flying: author.flying,
    onSky: (id) => late.onSky(id),
  };
}

/** The sky's reaction to the card: the turn of the ways and the second line under the names. */
function makeSky(book: KnowledgeBook, journey: Journey, writing: CardWriting): CardSky {
  const { strings } = locale;
  return new CardSky({
    book,
    journey,
    writing,
    texts: {
      writing: strings.cardWritingNote,
      linksWriting: strings.linksSearchingNote,
      noWays: strings.noWaysNote,
      noWaysMore: strings.noWaysMoreNote,
    },
  });
}

/** The watch over the checks: the star stood at, the one with its window open and the one the show shows. */
function makeWatch(book: KnowledgeBook, writing: CardWriting, journey: Journey, late: Late): CardWatch {
  const sight = browserPageSight;
  return new CardWatch(book, writing, browserClock, sight, journey.standingAt, journey.card, late.shownAt);
}

/** The words of a writing that did not end well. */
function writingTexts(): WritingTexts {
  const { strings } = locale;
  return {
    noLink: locale.api.offline,
    notWritten: strings.cardWritingFailed,
    notExtended: strings.cardMoreFailed,
  };
}

/**
 * @param dry the page is a trial page (`?dry`): nothing is saved, so no notes are kept
 * @param choice the route the author walks: the labels name the route «Дальше по маршруту» leads along
 * @param late what is assembled after the card (the links show, the windows of a question): see `Late`
 */
export function makeCard(
  book: KnowledgeBook,
  journey: Journey,
  dry: boolean,
  choice: RouteChoice,
  late: Late,
): CardParts {
  const clock = browserClock;
  const loaders = new CardLoaders();
  const author = makeAuthor(journey, late);
  const notices = makeNotices(book, journey, author, late);
  let watch: CardWatch | null = null;
  const writing = new CardWriting({
    book,
    clock,
    sight: browserPageSight,
    notes: browserNotes(() => clock.now()),
    loaders,
    outcomes: makeOutcomes(book, journey, author, notices, late),
    tab: browserTab(),
    texts: writingTexts(),
    dryPage: dry,
    onSaved: (id) => {
      watch?.kick(id);
    },
  });
  const checks = makeWatch(book, writing, journey, late);
  watch = checks;
  const sky = makeSky(book, journey, writing);
  // A message of a flight takes the line from a message about a card.
  const stopFlightNotice = effect(() => {
    if (journey.notice.value !== null) notices.dismiss();
  });
  stopAtPageEnd(stopFlightNotice, sky.dispose.bind(sky), checks.dispose.bind(checks));
  return {
    sky,
    loaders,
    ...frames(sky, author, journey, late),
    notices: noticeModel(journey, notices, author),
    window: makeWindow(book, journey, writing, author, late),
    labels: (stars, focus) => skyLabels(journey, sky, stars, choice, focus),
    resume: writing.resume.bind(writing),
  };
}
