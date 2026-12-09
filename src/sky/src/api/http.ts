// One HTTP call to the service, turned into a Result. Expected failures never leave this module as
// exceptions:
// - a lost connection, a call that took too long, or a gateway with no answer from the service is
//   `offline`;
// - an error answer is `service`, with the service's Russian text and code (ProblemDetails `detail` and
//   `type`, spec B001, clarification 4);
// - a malformed answer is `service` too, and is logged for the developer.
// A bug in this code is not an expected failure: it is thrown, not disguised as «offline».

import { fail, ok, type Result } from '../game/result';
import { DecodeError, fields, type Decoder } from './decode';
import type { components } from './types.gen';

type Wire = components['schemas'];
import { API_TEXT } from './text';

export interface HttpOptions {
  /** Every writing call carries `dry=true`: the service rolls the transaction back (spec F001, item 11). */
  readonly dryRun: boolean;
  /** `fetch`, injected for tests. */
  readonly fetch: typeof fetch;
}

export interface Request<T> {
  readonly method: 'GET' | 'POST';
  readonly path: string;
  readonly decode: Decoder<T, unknown>;
  readonly body?: unknown;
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
      headers: request.body === undefined ? {} : { 'Content-Type': 'application/json' },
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

const failed = <T>(status: number, text: string): Result<T> => {
  const problem = readProblem(text);
  if (problem.code === null && GATEWAY_STATUSES.has(status)) return fail('offline', API_TEXT.offline);
  return fail('service', problem.detail ?? API_TEXT.serviceError, problem.code, status);
};

const decoded = <T>(path: string, text: string, decode: Decoder<T, unknown>): Result<T> => {
  try {
    const parsed: unknown = text === '' ? null : JSON.parse(text);
    return ok(decode(parsed, path));
  } catch (error: unknown) {
    if (!(error instanceof DecodeError || error instanceof SyntaxError)) throw error;
    console.error(`Unexpected answer from ${path}:`, error.message);
    return fail('service', API_TEXT.malformed);
  }
};

export async function call<T>(options: HttpOptions, request: Request<T>): Promise<Result<T>> {
  const response = await send(options, request);
  const text = response === null ? null : await readText(response);
  if (response === null || text === null) return fail('offline', API_TEXT.offline);
  return response.ok ? decoded(request.path, text, request.decode) : failed(response.status, text);
}
