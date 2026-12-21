// The writing part of the card window: the buttons, the wait with its counter, the error with «Повторить»
// (spec F002, items 1, 2, 6, 8; 1.2: «Связи» and the search of links). What to show is decided by `cardOffer`,
// `linksOffer` and `waitOf`; this only draws it.

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { CardOffer, LinksOffer } from '../../game/card/cardText';
import { locale } from '../locales/locale';
import type { Wait } from './cardView';

export interface WritingActions {
  readonly write: () => void;
  readonly more: () => void;
  readonly retry: () => void;
  readonly links: () => void;
}

/** The time now, renewed every second while `active`; the counter of a wait reads it. */
function useNow(now: () => number, active: boolean): number {
  const [value, setValue] = useState(now);
  useEffect(() => {
    if (!active) return undefined;
    setValue(now());
    const timer = setInterval(() => {
      setValue(now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [now, active]);
  return value;
}

function waitText(kind: Wait['kind']): string {
  const s = locale.strings;
  if (kind === 'links') return s.linksSearching;
  return kind === 'card' ? s.cardWaitingCard : s.cardWaitingMore;
}

/** «ИИ пишет карточку… 12 с · обычно около 8 с»; «ищутся связи… 12 с» (no usual time for the links). */
export function WaitLine({ wait }: { readonly wait: Wait }): JSX.Element {
  const s = locale.strings;
  return (
    <p class="card__wait" role="status">
      <span class="card__wait-text">{waitText(wait.kind)}</span>
      {wait.elapsed !== null && (
        <span class="card__wait-count">{`${String(wait.elapsed)} ${s.seconds}`}</span>
      )}
      {wait.typical !== null && (
        <span class="card__wait-typical">{`${s.cardWaitTypical} ${String(wait.typical)} ${s.seconds}`}</span>
      )}
    </p>
  );
}

interface Props {
  readonly offer: CardOffer;
  /** What the window offers about the links (`none` when the sky cannot show or ask for them). */
  readonly links: LinksOffer;
  /** The wait to show when an offer is «waiting»; computed by the window from the clock below. */
  readonly waitFor: (now: number, kind: Wait['kind']) => Wait;
  readonly now: () => number;
  readonly actions: WritingActions;
}

function cardPart(
  offer: CardOffer,
  actions: WritingActions,
  wait: Props['waitFor'],
  time: number,
): JSX.Element | null {
  const s = locale.strings;
  switch (offer.offer) {
    case 'write':
      return (
        <button type="button" class="card__button" onClick={actions.write}>
          {s.cardWrite}
        </button>
      );
    case 'more':
      return (
        <button type="button" class="card__button" onClick={actions.more}>
          {s.cardMore}
        </button>
      );
    case 'waiting':
      return <WaitLine wait={wait(time, offer.kind)} />;
    case 'failed':
      return (
        <>
          <p class="card__problem card__problem--inline" role="alert">
            {offer.error ?? (offer.kind === 'card' ? s.cardWritingFailed : s.cardMoreFailed)}
          </p>
          {offer.retry !== false && (
            <button type="button" class="card__button" onClick={actions.retry}>
              {s.cardRetry}
            </button>
          )}
        </>
      );
    case 'unsaved':
      return <p class="card__dim">{s.cardUnsaved}</p>;
    case 'nothing':
      return null;
  }
}

function linksPart(
  offer: LinksOffer,
  actions: WritingActions,
  wait: Props['waitFor'],
  time: number,
): JSX.Element | null {
  const s = locale.strings;
  switch (offer.offer) {
    case 'show':
    case 'ask':
      return (
        <button type="button" class="card__button" onClick={actions.links}>
          {s.linksButton}
        </button>
      );
    case 'waiting':
      return <WaitLine wait={wait(time, 'links')} />;
    case 'failed':
      return (
        <>
          <p id="card-links-error" class="card__problem card__problem--inline" role="alert">
            {offer.error ?? s.linksFailed}
          </p>
          {offer.retry && (
            <button
              type="button"
              class="card__button"
              aria-describedby="card-links-error"
              onClick={actions.retry}
            >
              {s.cardRetry}
            </button>
          )}
        </>
      );
    case 'none':
      return null;
  }
}

export function CardWriting({ offer, links, waitFor, now, actions }: Props): JSX.Element | null {
  const time = useNow(now, offer.offer === 'waiting' || links.offer === 'waiting');
  const card = cardPart(offer, actions, waitFor, time);
  const linked = linksPart(links, actions, waitFor, time);
  if (card === null && linked === null) return null;
  return (
    <div class="card__offer">
      {card}
      {linked}
    </div>
  );
}
