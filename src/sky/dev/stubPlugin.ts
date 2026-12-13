// Vite plugin for `npm run dev:stub`: answers `/api/*` from StubService instead of forwarding to the
// product service. Writing answers wait a little, as the AI does, so the waiting screens can be seen.

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { routeKey, StubService, type StubReply } from './stubService.ts';

/** How long a question «thinks», ms: long enough to see the waiting, short enough to work. */
const AI_DELAY_MS = 2_500;
/** How long any other call takes on the wire, ms. */
const NETWORK_DELAY_MS = 120;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const readBody = async (request: IncomingMessage): Promise<Record<string, unknown>> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) if (chunk instanceof Buffer) chunks.push(chunk);
  if (chunks.length === 0) return {};
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
  return typeof parsed === 'object' && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {};
};

const send = (response: ServerResponse, reply: StubReply): void => {
  response.statusCode = reply.status;
  response.setHeader('Content-Type', reply.status < 400 ? 'application/json' : 'application/problem+json');
  // B001 (clarification 17) asks it of the search by the number of a send; the stand-in says it of every
  // reply, none of which is worth keeping.
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify(reply.body));
};

async function answer(service: StubService, request: IncomingMessage, url: URL): Promise<StubReply> {
  const method = request.method ?? 'GET';
  const body = method === 'POST' ? await readBody(request) : {};
  const asksTheAi = routeKey(method, url.pathname).startsWith('POST /questions');
  // The number of the send; a second send with the number being answered gets 409 (the same request) or
  // 422 (another one) at once, as the real one.
  const header = request.headers['idempotency-key'];
  const submission = asksTheAi && typeof header === 'string' ? header : null;
  // Compared as written sends are: the canonical text, so a send differing by spaces is the same request.
  const sent = service.sentAs(method, url, body);
  const busy = service.startWriting(submission, sent);
  if (busy !== null) return busy;
  try {
    await delay(asksTheAi ? AI_DELAY_MS : NETWORK_DELAY_MS);
    return await service.dispatchAsync(method, url, body, submission);
  } finally {
    service.stopWriting(submission, sent);
  }
}

export function stubApiPlugin(): Plugin {
  const service = new StubService();
  // The page opened with `?empty` gets an empty sky of its own (its address comes as the referer);
  // `?empty=reset` starts it anew, so the first entry can be seen again.
  let empty = new StubService(true);
  const serviceFor = (request: IncomingMessage): StubService => {
    const page = new URL(request.headers.referer ?? 'http://stub').searchParams;
    if (!page.has('empty')) return service;
    if (page.get('empty') === 'reset' && request.url?.startsWith('/api/sky') === true) {
      empty = new StubService(true);
    }
    return empty;
  };
  return {
    name: 'atlas-stub-api',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? '/', 'http://stub');
        if (!url.pathname.startsWith('/api/')) {
          next();
          return;
        }
        answer(serviceFor(request), request, url).then(
          (reply) => {
            send(response, reply);
          },
          (error: unknown) => {
            send(response, { status: 500, body: { status: 500, detail: String(error) } });
          },
        );
      });
    },
  };
}
