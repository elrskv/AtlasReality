// The writing part of the card window: the button, the wait with its counter, the error with «Повторить»
// (spec F002, items 1, 2, 6, 8). What to show is decided by `cardOffer` and `waitOf`; this only draws it.

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { CardOffer } from '../../game/card/cardText';
import { locale } from '../locales/locale';
import type { Wait } from './cardView';

export interface WritingActions {
  readonly write: () => void;
  readonly more: () => void;
  readonly retry: () => void;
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

/** «ИИ пишет карточку… 12 с · обычно около 8 с». */
export function WaitLine({ wait }: { readonly wait: Wait }): JSX.Element {
  const s = locale.strings;
  return (
    <p class="card__wait" role="status">
      <span class="card__wait-text">{wait.kind === 'card' ? s.cardWaitingCard : s.cardWaitingMore}</span>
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
  /** The wait to show when `offer` is «waiting»; computed by the window from the clock below. */
  readonly waitFor: (now: number) => Wait;
  readonly now: () => number;
  readonly actions: WritingActions;
}

export function CardWriting({ offer, waitFor, now, actions }: Props): JSX.Element | null {
  const s = locale.strings;
  const time = useNow(now, offer.offer === 'waiting');
  switch (offer.offer) {
    case 'write':
      return (
        <div class="card__offer">
          <button type="button" class="card__button" onClick={actions.write}>
            {s.cardWrite}
          </button>
        </div>
      );
    case 'more':
      return (
        <div class="card__offer">
          <button type="button" class="card__button" onClick={actions.more}>
            {s.cardMore}
          </button>
        </div>
      );
    case 'waiting':
      return (
        <div class="card__offer">
          <WaitLine wait={waitFor(time)} />
        </div>
      );
    case 'failed':
      return (
        <div class="card__offer">
          <p class="card__problem card__problem--inline" role="alert">
            {offer.error ?? (offer.kind === 'card' ? s.cardWritingFailed : s.cardMoreFailed)}
          </p>
          <button type="button" class="card__button" onClick={actions.retry}>
            {s.cardRetry}
          </button>
        </div>
      );
    case 'unsaved':
      return (
        <div class="card__offer">
          <p class="card__dim">{s.cardUnsaved}</p>
        </div>
      );
    case 'nothing':
      return null;
  }
}
