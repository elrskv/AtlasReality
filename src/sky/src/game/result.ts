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
}

export type Result<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: Failure };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export const fail = <T>(kind: FailureKind, message: string, code: string | null = null): Result<T> => ({
  ok: false,
  error: { kind, message, code },
});
