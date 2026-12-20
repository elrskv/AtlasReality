// One HTTP call to the service, turned into a Result. Expected failures never leave this module as
// exceptions:
// - a lost connection, a call that took too long, or a gateway with no answer from the service is
//   `offline`;
// - an error answer is `service`, with its code (ProblemDetails `type`, spec B001, clarification 4) and the
//   service's own text, the ProblemDetails `detail`, as it is (spec F001, clarification 24); the interface's
//   text only where the service gave none: the interface's text for the code, else a generic one;
// - a malformed answer is `service` too, and is logged for the developer.
// A bug in this code is not an expected failure: it is thrown, not disguised as «offline».

import { fail, ok, type Result } from '../game/core/result';
import { DecodeError, fields, type Decoder } from './decode';
import type { components } from './types.gen';

type Wire = components['schemas'];

/** The texts an error is told with: the interface's locale, handed in by the assembly (main.ts). */
export interface ErrorTexts {
  readonly offline: string;
  readonly serviceError: string;
  readonly malformed: string;
  /** The text for a service error code (ProblemDetails `type`); `null` when the locale does not know it. */
  readonly forCode: (code: string) => string | null;
}

export interface HttpOptions {
  /** Every writing call carries `dry=true`: the service rolls the transaction back (spec F001, item 11). */
  readonly dryRun: boolean;
  /** `fetch`, injected for tests. */
  readonly fetch: typeof fetch;
  readonly texts: ErrorTexts;
}

export interface Request<T> {
  readonly method: 'GET' | 'POST';
  readonly path: string;
  readonly decode: Decoder<T, unknown>;
  readonly body?: unknown;
  /** Headers of the call besides the content type: `Idempotency-Key` of a question. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Give up after this long, ms: the call is then `offline`. */
  readonly timeoutMs: number;
}

/** Statuses a gateway (the Vite proxy, a reverse proxy) answers with when the service itself is not there. */
const GATEWAY_STATUSES: ReadonlySet<number> = new Set([502, 503, 504]);

interface Problem {
  readonly code: string | null;
  readonly detail: string | null;
}

/** ProblemDetails from an error body, if the body is one; anything else gives nulls. */
const readProblem = (text: string): Problem => {
  const optionalString = (value: unknown): string | null => (typeof value === 'string' ? value : null);
  try {
    const parsed: unknown = JSON.parse(text);
    const problem = fields<Wire['ProblemDetails']>(parsed, 'problem');
    return { code: problem.get('type', optionalString), detail: problem.get('detail', optionalString) };
  } catch {
    return { code: null, detail: null };
  }
};

const send = async (options: HttpOptions, request: Request<unknown>): Promise<Response | null> => {
  const url = request.method === 'POST' && options.dryRun ? `${request.path}?dry=true` : request.path;
  try {
    return await options.fetch(url, {
      method: request.method,
      headers: {
        ...(request.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...request.headers,
      },
      body: request.body === undefined ? null : JSON.stringify(request.body),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(request.timeoutMs),
    });
  } catch {
    return null;
  }
};

const readText = async (response: Response): Promise<string | null> => {
  try {
    return await response.text();
  } catch {
    return null;
  }
};

const failed = <T>(status: number, text: string, texts: ErrorTexts): Result<T> => {
  const problem = readProblem(text);
  if (problem.code === null && GATEWAY_STATUSES.has(status)) return fail('offline', texts.offline);
  // The service's own text, as it is (clarification 24); the locale's text for a known code, else a generic
  // one, only when the service gave none.
  const known = problem.code === null ? null : texts.forCode(problem.code);
  const own = problem.detail !== null && problem.detail.trim() !== '' ? problem.detail : null;
  const message = own ?? known ?? texts.serviceError;
  return fail('service', message, problem.code, status, own ?? undefined);
};

const decoded = <T>(
  path: string,
  text: string,
  decode: Decoder<T, unknown>,
  texts: ErrorTexts,
): Result<T> => {
  try {
    const parsed: unknown = text === '' ? null : JSON.parse(text);
    return ok(decode(parsed, path));
  } catch (error: unknown) {
    if (!(error instanceof DecodeError || error instanceof SyntaxError)) throw error;
    console.error(`Unexpected answer from ${path}:`, error.message);
    return fail('service', texts.malformed);
  }
};

export async function call<T>(options: HttpOptions, request: Request<T>): Promise<Result<T>> {
  const response = await send(options, request);
  const text = response === null ? null : await readText(response);
  if (response === null || text === null) return fail('offline', options.texts.offline);
  return response.ok
    ? decoded(request.path, text, request.decode, options.texts)
    : failed(response.status, text, options.texts);
}
