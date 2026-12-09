// Vite plugin for `npm run dev:stub`: answers `/api/*` from StubService instead of forwarding to the
// product service. Writing answers wait a little, as the AI does, so the waiting screens can be seen.

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { routeKey, StubService, type StubReply } from './stubService.ts';

/** How long a question «thinks», ms: long enough to see the waiting, short enough to work. */
const AI_DELAY_MS = 2_500;
/** How long any other call takes on the wire, ms. */
const NETWORK_DELAY_MS = 120;

/**
 * three.js announces each renderer and scene it creates to `__THREE_DEVTOOLS__` when that exists. The stub
 * page collects them in `__observed`, so a check in the browser can read `renderer.info` (task T33) without
 * the product code exposing anything. A real three.js devtools extension, if present, is left alone.
 */
const OBSERVE_THREE = `if (window.__THREE_DEVTOOLS__ === undefined) {
  window.__observed = [];
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe', (event) => { window.__observed.push(event.detail); });
}`;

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
  response.end(JSON.stringify(reply.body));
};

async function answer(service: StubService, request: IncomingMessage, url: URL): Promise<StubReply> {
  const method = request.method ?? 'GET';
  const body = method === 'POST' ? await readBody(request) : {};
  const asksTheAi = routeKey(method, url.pathname).startsWith('POST /questions');
  await delay(asksTheAi ? AI_DELAY_MS : NETWORK_DELAY_MS);
  return service.dispatch(method, url, body);
}

export function stubApiPlugin(): Plugin {
  const service = new StubService();
  return {
    name: 'atlas-stub-api',
    transformIndexHtml: () => [{ tag: 'script', children: OBSERVE_THREE, injectTo: 'head-prepend' }],
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? '/', 'http://stub');
        if (!url.pathname.startsWith('/api/')) {
          next();
          return;
        }
        answer(service, request, url).then(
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
