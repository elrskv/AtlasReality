// A call to the service either succeeds or fails with a text for a person. Errors are never thrown
// across the port and never swallowed: the game decides what to show (frontend standard, section 4).

/** Why a call failed, as far as the game needs to tell. */
export type FailureKind =
  /** No connection to the atlas: the request did not reach the service or the answer did not come back. */
  | 'offline'
  /** The service answered with an error; `message` is its Russian text, shown as is. */
  | 'service';

export interface Failure {
  readonly kind: FailureKind;
  readonly message: string;
  /**
   * The service's code of the error, ProblemDetails `type` (B001 plan, «Ошибки»): `not-found`, `ai-timeout`,
   * `ai-bad-answer`…; `null` when the service gave none. The game tells errors apart by it, never by text.
   */
  readonly code: string | null;
  /** The HTTP status of an error answer, when there was one. */
  readonly status?: number;
}

/** The service understood the call and said no (a 4xx answer): unlike a failure on its side, that is final. */
export const isRefusal = (error: Failure): boolean =>
  error.kind === 'service' && error.status !== undefined && error.status >= 400 && error.status < 500;

/** The codes of the AI's failures (B001 plan, «Ошибки»): the service wrote nothing. */
const AI_FAILURES: ReadonlySet<string> = new Set(['ai-timeout', 'ai-bad-answer', 'ai-unavailable']);

/** The AI failed: the question or the card was not written. */
export const isAiFailure = (error: Failure): boolean => error.code !== null && AI_FAILURES.has(error.code);

export type Result<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: Failure };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export const fail = <T>(
  kind: FailureKind,
  message: string,
  code: string | null = null,
  status?: number,
): Result<T> => ({
  ok: false,
  error: status === undefined ? { kind, message, code } : { kind, message, code, status },
});
