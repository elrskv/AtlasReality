// Vite plugin for `npm run dev:stub`: answers `/api/*` from StubService instead of forwarding to the
// product service. Writing answers wait a little, as the AI does, so the waiting screens can be seen:
// 2.5 s, or what the page address asks (`?delay=0|3|15|error|error15`, see stubScenes.ts).

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { aiWait } from './stubScenes.ts';
import { routeKey, StubService, type StubReply } from './stubService.ts';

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

/** The AI fails after the wait the page asked for (`?delay=error`), as B001 `ai-bad-answer`. */
const aiFails: StubReply = {
  status: 502,
  body: { type: 'ai-bad-answer', title: 'ai-bad-answer', status: 502, detail: 'ИИ не ответил (сцена)' },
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
  const wait = aiWait(new URL(request.headers.referer ?? 'http://stub').searchParams);
  const fails = asksTheAi && wait.fails;
  if (fails && submission !== null) service.failingAi.add(submission);
  try {
    await delay(asksTheAi ? wait.ms : NETWORK_DELAY_MS);
    // A send with no number has no written question to come back to: it fails at once.
    if (fails && submission === null) return aiFails;
    return await service.dispatchAsync(method, url, body, submission);
  } finally {
    if (fails && submission !== null) service.failingAi.delete(submission);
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
