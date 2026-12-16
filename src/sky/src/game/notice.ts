import type { Failure } from './result';

/** A move the service failed on, with its own text: told as that text and what is not confirmed. */
export interface Unconfirmed {
  readonly kind: 'flight-unconfirmed' | 'back-unconfirmed';
  /** The service's own text (ProblemDetails `detail`, clarification 24). */
  readonly detail: string;
}

/** What went wrong in a way the author should be told. */
export type Notice = 'flight-not-written' | 'flight-refused' | 'back-failed' | Unconfirmed;

/**
 * The notice of a flight or a «Назад» of unknown outcome (spec F001, clarification 10): a 5xx answer with the
 * service's text is told with that text; no answer at all, or a 5xx with none, with the fixed «no connection».
 */
export function unconfirmed(move: 'flight' | 'back', error: Failure): Notice {
  const detail = error.kind === 'service' ? error.detail?.trim() : undefined;
  if (detail === undefined || detail === '') return move === 'flight' ? 'flight-not-written' : 'back-failed';
  return { kind: move === 'flight' ? 'flight-unconfirmed' : 'back-unconfirmed', detail };
}
