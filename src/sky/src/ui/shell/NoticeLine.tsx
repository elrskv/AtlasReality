// A short line at the bottom: what the author did did not reach the atlas (spec F001, clarification 10), or
// a card was written, extended or failed (spec F002, clarification 15). A message of a flight stays until it
// is touched or the next flight; there is no retry. A message about a card stays 8 s, and «Читать» opens its
// window. One line for the whole sky: the newest message is on it.

import type { ReadonlySignal } from '@preact/signals';
import type { JSX } from 'preact';
import type { Notice } from '../../game/journey/journey';
import type { CardNotice } from '../../game/card/notices';
import { locale } from '../locales/locale';

/** What the line reads and calls. */
export interface NoticeModel {
  readonly notice: ReadonlySignal<Notice | null>;
  readonly dismiss: () => void;
  readonly card: ReadonlySignal<CardNotice | null>;
  /** «Читать». */
  readonly read: () => void;
  readonly dismissCard: () => void;
}

const TEXTS = {
  'flight-not-written': locale.strings.flightNotWritten,
  'flight-refused': locale.strings.flightRefused,
  'flight-service-failed': locale.strings.flightServiceFailed,
  'back-failed': locale.strings.backFailed,
  'back-refused': locale.strings.backRefused,
  'back-service-failed': locale.strings.backServiceFailed,
  'flight-unwritten': locale.strings.flightUnwritten,
  'back-unwritten': locale.strings.backUnwritten,
  'trail-elsewhere': locale.strings.trailElsewhere,
} as const;

function textOf(notice: Notice): string {
  if (typeof notice === 'string') return TEXTS[notice];
  return notice.kind === 'flight-unconfirmed'
    ? locale.strings.flightUnconfirmed(notice.detail)
    : locale.strings.backUnconfirmed(notice.detail);
}

function CardLine({
  model,
  notice,
}: {
  readonly model: NoticeModel;
  readonly notice: CardNotice;
}): JSX.Element {
  return (
    <div class="notice notice--card">
      <button type="button" class="notice__text" onClick={model.dismissCard}>
        {notice.text}
      </button>
      {notice.readable && (
        <button type="button" class="notice__read" aria-label={locale.strings.readLabel} onClick={model.read}>
          {locale.strings.read}
        </button>
      )}
    </div>
  );
}

/** The live region stays in the page, so a screen reader hears the line when it appears. */
export function NoticeLine({ model }: { readonly model: NoticeModel }): JSX.Element {
  const flight = model.notice.value;
  const card = model.card.value;
  return (
    <div class="notice-area" aria-live="polite">
      {flight !== null && (
        <button type="button" class="notice" onClick={model.dismiss}>
          {textOf(flight)}
        </button>
      )}
      {card !== null && <CardLine model={model} notice={card} />}
    </div>
  );
}
