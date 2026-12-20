// The assembly of the card (spec F002, task T11): the writing machine, the watch over the checks, the rings,
// the messages and the sky's reaction, each given what it needs. Like main.ts, it is a place that knows every
// layer and holds no logic.

import { effect } from '@preact/signals-core';
import { localCardNotes } from '../api/cardNotes';
import { browserCardBuzz, browserPageSight } from '../engine/card/cardDevice';
import { browserClock } from '../engine/platform/device';
import { CardSky } from '../game/card/cardSky';
import { CardWatch } from '../game/card/cardWatch';
import { CardWriting } from '../game/card/cardWriting';
import type { Journey } from '../game/journey/journey';
import type { KnowledgeBook } from '../game/card/knowledgeBook';
import { CardLoaders } from '../game/card/loaderPose';
import { Notices } from '../game/card/notices';
import type { WritingNotes } from '../game/core/ports';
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
    return localCardNotes(window.localStorage);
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

/** The messages about the end of a writing; one line with the flights' messages: the newest is on it. */
function makeNotices(book: KnowledgeBook, journey: Journey): Notices {
  const { strings } = locale;
  return new Notices({
    clock: browserClock,
    opened: journey.card,
    open: (id) => {
      journey.openCard(id);
    },
    same: (a, b) => book.canonicalId(a) === book.canonicalId(b),
    texts: {
      written: strings.noticeWritten,
      extended: strings.noticeExtended,
      failed: strings.noticeFailed,
      moreFailed: strings.noticeMoreFailed,
    },
    beforeShow: () => {
      journey.dismissNotice();
    },
  });
}

function noticeModel(journey: Journey, notices: Notices): NoticeModel {
  return {
    notice: journey.notice,
    dismiss: journey.dismissNotice.bind(journey),
    card: notices.current,
    read: notices.read.bind(notices),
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

/** The sky's reaction to the card: the turn of the ways and the second line under the names. */
function makeSky(book: KnowledgeBook, journey: Journey, writing: CardWriting): CardSky {
  const { strings } = locale;
  return new CardSky({
    book,
    journey,
    writing,
    texts: {
      writing: strings.cardWritingNote,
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
  const notices = makeNotices(book, journey);
  let watch: CardWatch | null = null;
  const writing = new CardWriting({
    book,
    clock,
    sight: browserPageSight,
    notes: browserNotes(),
    loaders,
    outcomes: Notices.sink(notices, browserCardBuzz),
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
    notices: noticeModel(journey, notices),
    window: { writing, savedBaseOf: (id) => book.savedBaseOf(id), now: () => clock.now() },
    labels: (stars) => skyLabels(journey, sky, stars, choice),
    resume: writing.resume.bind(writing),
  };
}
