import preact from '@preact/preset-vite';
import type { PluginOption, ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';
import { observeThreePlugin } from './dev/observePlugin.ts';
import { stubApiPlugin } from './dev/stubPlugin.ts';
import { fillPage } from './src/ui/locales/page.ts';
import { ru } from './src/ui/locales/ru.ts';

/** The page's title and the canvas's label from the locale, in the dev server and the build (criterion 12). */
export const localePage = {
  name: 'atlas-locale-page',
  transformIndexHtml: (html: string): string => fillPage(html, ru.page),
};

/** The plugins of the build (`stub` false) and of the dev server over the made-up universe; tested. */
export function skyPlugins(stub: boolean): PluginOption[] {
  return stub
    ? [preact(), localePage, observeThreePlugin(), stubApiPlugin()]
    : [preact(), localePage, observeThreePlugin()];
}

/**
 * The product service the dev server forwards `/api` to: by default 5091, over the test copy of the base,
 * which cannot write (plan of spec F001, article 25). The working 5090 only when named in `ATLAS_API`.
 * Mode `stub` answers from the made-up universe instead (task T06).
 *
 * The service refuses a write whose Origin is not its own (spec B002, clarification 8). A page of this dev
 * server sends the dev server's origin, so the proxy presents it as the service's own: Host and Origin of
 * the target. Only the dev server's own origin is rewritten: a request from another site keeps its Origin
 * and the service refuses it, so the dev server is no back door for writes. Vite has already checked Host.
 */
function apiProxy(): ProxyOptions {
  const target = process.env['ATLAS_API'] || 'http://127.0.0.1:5091';
  const url = new URL(target);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`ATLAS_API must be an http(s) address, got "${target}"`);
  }
  return {
    target,
    changeOrigin: true,
    configure: (proxy) => {
      proxy.on('proxyReq', (outgoing, incoming) => {
        const { origin, host } = incoming.headers;
        if (origin !== undefined && host !== undefined && origin === `http://${host}`) {
          outgoing.setHeader('origin', url.origin);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const stub = mode === 'stub';
  const proxy: Record<string, ProxyOptions> = stub ? {} : { '/api': apiProxy() };
  return {
    plugins: skyPlugins(stub),
    server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
    build: {
      outDir: 'dist',
      target: 'es2023',
      sourcemap: true,
      // three.js with its WebGPU renderer is ~0.8 MB minified and is needed before the first frame; the sky
      // is one page served on the home network, so splitting it would only add round trips.
      chunkSizeWarningLimit: 1_200,
    },
    test: {
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'dev/**/*.test.ts'],
      coverage: {
        provider: 'v8',
        include: ['src/game/**'],
        exclude: ['src/game/**/*.test.ts', 'src/game/core/testing.ts', 'src/game/journey/journeyTesting.ts'],
        thresholds: { lines: 80 },
      },
    },
  };
});
