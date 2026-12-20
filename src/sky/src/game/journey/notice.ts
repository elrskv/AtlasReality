import type { Failure } from '../core/result';

/** A move the service failed on, with its own text: told as that text and what is not confirmed. */
export interface Unconfirmed {
  readonly kind: 'flight-unconfirmed' | 'back-unconfirmed';
  /** The service's own text (ProblemDetails `detail`, clarification 24), else the text the client made of the failure. */
  readonly detail: string;
}

/** What went wrong in a way the author should be told. */
export type Notice =
  | 'flight-not-written'
  | 'flight-refused'
  | 'flight-service-failed'
  | 'back-failed'
  | 'back-refused'
  | 'back-service-failed'
  // The trail was read (the connection is fine), and it says the move was not written or the atlas is elsewhere.
  | 'flight-unwritten'
  | 'back-unwritten'
  | 'trail-elsewhere'
  | Unconfirmed;

/** Text ends with no blanks, stops, commas or colons: it is followed by «, перелёт не подтверждён». */
const trimmed = (text: string): string => text.replace(/[\s.,;:!?…]+$/u, '').trim();

/**
 * The notice of a flight or a «Назад» of unknown outcome (spec F001, clarification 10). No answer at all is the
 * fixed «no connection». A failure of the service (a 5xx) is told by its own text — its `detail`, else the
 * `message` the client made of it (the text of a known code, or a generic one) — and a generic notice when
 * there is none.
 */
export function unconfirmed(move: 'flight' | 'back', error: Failure): Notice {
  if (error.kind !== 'service') return move === 'flight' ? 'flight-not-written' : 'back-failed';
  const text = trimmed(error.detail?.trim() || error.message);
  if (text === '') return move === 'flight' ? 'flight-service-failed' : 'back-service-failed';
  return { kind: move === 'flight' ? 'flight-unconfirmed' : 'back-unconfirmed', detail: text };
}
