// The assembly of the card (spec F002, task T11): the writing machine, the watch over the checks, the rings,
// the messages and the sky's reaction, each given what it needs. Like main.ts, it is a place that knows every
// layer and holds no logic.

import { effect } from '@preact/signals-core';
import { localCardNotes } from '../api/cardNotes';
import { sessionTabId } from '../api/tabId';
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
import type { KnowledgeId } from '../game/core/model';
import type { TabId, WritingNotes } from '../game/core/ports';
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
  /** Once a frame: the sky's reaction moves on, the author's state is fed. */
  readonly advance: (seconds: number) => void;
  /** The video card is lost: the author's state stops waiting for frames. */
  readonly lost: () => void;
  /** The rings of the writings in progress, drawn by the engine. */
  readonly loaders: CardLoaders;
  /** What the line of messages reads and calls: the flights' messages and those about the cards. */
  readonly notices: NoticeModel;
  /** What the card window needs to write. */
  readonly window: CardDeps;
  /** The labels of the sky, with the second lines of the card. */
  readonly labels: (stars: StarStore) => SkyLabels;
  /**
   * Look for the writings the notes of this browser hold (a reload during a writing). Called once the sky is up:
   * an outcome found earlier would spend its 8 s of message before the line of messages can show it.
   */
  readonly resume: () => void;
}

/** The notes of the writings, in `localStorage`; where the browser gives none the page keeps none. */
function browserNotes(): WritingNotes {
  try {
    return localCardNotes(window.localStorage, () => browserClock.now());
  } catch {
    return {
      load: () => [],
      save: () => undefined,
      update: () => undefined,
      remove: () => undefined,
      settle: () => undefined,
    };
  }
}

/** The number of this tab, in `sessionStorage`; where the browser gives none it lives as long as the page. */
function browserTab(): TabId {
  try {
    return sessionTabId(window.sessionStorage);
  } catch {
    return sessionTabId(null);
  }
}

/** The messages about the end of a writing; one line with the flights' messages: the newest is on it. */
function makeNotices(book: KnowledgeBook, journey: Journey, author: AuthorState): Notices {
  const { strings } = locale;
  const open = (id: KnowledgeId): void => {
    journey.openCard(id);
  };
  return new Notices({
    clock: browserClock,
    blocked: author.blocked,
    open,
    // The show of the links is assembled by task T28 of plan F002 1.2; until then «Показать» opens the window.
    show: open,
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

/** Whether the author is free; the question field, the answer window and the reveal join it in task T28. */
function makeAuthor(journey: Journey): AuthorState {
  return new AuthorState({
    flying: () => journey.flying,
    windowOpen: () => journey.card.peek() !== null,
    field: browserFieldFocus,
    sight: browserPageSight,
  });
}

/** What the card does once a frame, and when the frames stop for good. */
function frames(sky: CardSky, author: AuthorState, journey: Journey): Pick<CardParts, 'advance' | 'lost'> {
  return {
    advance: (seconds) => {
      sky.advance(seconds);
      author.feed(journey.flying, false);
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
    // The show of the links is assembled by task T28.
    show: open,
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
function skyLabels(journey: Journey, sky: CardSky, stars: StarStore, choice: RouteChoice): SkyLabels {
  return new SkyLabels(
    {
      choice,
      knowledge: journey.knowledge,
      constellations: journey.constellations,
      hinted: journey.hinted,
      hintedArea: journey.hintedArea,
      level: journey.level,
      standingAt: journey.standingAt,
      cameFrom: journey.cameFrom,
      ways: journey.ways,
      notes: sky.notes,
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
): CardDeps {
  const actions = new CardActions({
    close: () => {
      journey.closeCard();
    },
    view: (id) => book.view(id),
    writing,
    propose: (id) => writing.links(id),
    // The show of the links is assembled by task T28; until then «Связи» of a star with ways does nothing.
    show: () => undefined,
  });
  return {
    writing,
    actions,
    savedBaseOf: (id) => book.savedBaseOf(id),
    now: () => browserClock.now(),
    flying: author.flying,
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

/**
 * @param dry the page is a trial page (`?dry`): nothing is saved, so no notes are kept
 * @param choice the route the author walks: the labels name the route «Дальше по маршруту» leads along
 */
export function makeCard(
  book: KnowledgeBook,
  journey: Journey,
  dry: boolean,
  choice: RouteChoice,
): CardParts {
  const clock = browserClock;
  const { strings } = locale;
  const loaders = new CardLoaders();
  const author = makeAuthor(journey);
  const notices = makeNotices(book, journey, author);
  let watch: CardWatch | null = null;
  const writing = new CardWriting({
    book,
    clock,
    sight: browserPageSight,
    notes: browserNotes(),
    loaders,
    outcomes: makeOutcomes(book, journey, author, notices),
    tab: browserTab(),
    texts: {
      noLink: locale.api.offline,
      notWritten: strings.cardWritingFailed,
      notExtended: strings.cardMoreFailed,
    },
    dryPage: dry,
    onSaved: (id) => {
      watch?.kick(id);
    },
  });
  const checks = new CardWatch(book, writing, clock, browserPageSight, journey.standingAt, journey.card);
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
    ...frames(sky, author, journey),
    notices: noticeModel(journey, notices, author),
    window: makeWindow(book, journey, writing, author),
    labels: (stars) => skyLabels(journey, sky, stars, choice),
    resume: writing.resume.bind(writing),
  };
}
