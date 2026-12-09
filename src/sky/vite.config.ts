import preact from '@preact/preset-vite';
import type { ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';
import { observeThreePlugin } from './dev/observePlugin.ts';
import { stubApiPlugin } from './dev/stubPlugin.ts';

/**
 * The product service the dev server forwards `/api` to: by default 5091, over the test copy of the base,
 * which cannot write (plan of spec F001, article 25). The working 5090 only when named in `ATLAS_API`.
 * Mode `stub` answers from the made-up universe instead (task T06).
 */
const apiTarget = process.env['ATLAS_API'] ?? 'http://127.0.0.1:5091';

/**
 * The service refuses a write whose Origin is not its own (spec B002, clarification 8). The browser sends the
 * dev server's origin, so the proxy presents the request as the service's own: Origin and Host of the target.
 * The dev server listens on 127.0.0.1 only, so this lets in nothing from outside the PC.
 */
const apiProxy: ProxyOptions = {
  target: apiTarget,
  changeOrigin: true,
  headers: { origin: new URL(apiTarget).origin },
};

export default defineConfig(({ mode }) => {
  const stub = mode === 'stub';
  const proxy: Record<string, ProxyOptions> = stub ? {} : { '/api': apiProxy };
  return {
    plugins: stub ? [preact(), observeThreePlugin(), stubApiPlugin()] : [preact(), observeThreePlugin()],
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
        exclude: ['src/game/**/*.test.ts', 'src/game/testing.ts', 'src/game/journeyTesting.ts'],
        thresholds: { lines: 80 },
      },
    },
  };
});
