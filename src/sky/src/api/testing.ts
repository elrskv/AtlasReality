// Test doubles for the api's tests: the interface's locale is the assembly's to hand in (main.ts), not the api's.

import type { StubService } from '../../dev/stubService';
import type { ErrorTexts } from './http';

export const TEST_TEXTS: ErrorTexts = {
  offline: 'offline text',
  serviceError: 'service error text',
  malformed: 'malformed text',
  forCode: (code) => (code === 'nothing-behind' ? 'nothing behind text' : null),
};

/**
 * `fetch` served by the stand-in service in memory, the same code the dev server uses. `lose` drops the
 * response of a request after the service served it, as a lost connection does.
 */
export function stubFetch(
  service: StubService,
  lose: (method: string, path: string) => boolean = () => false,
): typeof fetch {
  return (input, init) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      'http://sky',
    );
    const raw = typeof init?.body === 'string' ? init.body : '{}';
    const parsed: unknown = JSON.parse(raw);
    const body =
      typeof parsed === 'object' && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {};
    const method = init?.method ?? 'GET';
    const submission = new Headers(init?.headers).get('Idempotency-Key');
    const reply = service.dispatch(method, url, body, submission);
    if (lose(method, url.pathname)) return Promise.reject(new TypeError('connection lost'));
    return Promise.resolve(new Response(JSON.stringify(reply.body), { status: reply.status }));
  };
}
