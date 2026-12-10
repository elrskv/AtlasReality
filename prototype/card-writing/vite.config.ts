// Probe 028 (throwaway): `three` and the rest come from the main checkout's node_modules, because this worktree
// has none. The engine modules of src/sky are imported read-only.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Plugin = any;

const MAIN_SKY = 'D:/Projects/AtlasReality/src/sky';
const WT = process.cwd().split('\\').join('/').replace(/\/prototype\/card-writing$/, '');

/** Any bare import from a file of this worktree is resolved as if it sat in the main checkout's sky. */
function mainModules(): Plugin {
  return {
    name: 'probe028-main-modules',
    enforce: 'pre',
    async resolveId(this: any, id: string, importer: string | undefined, options: object) {
      if (id.startsWith('.') || id.startsWith('/') || /^[A-Za-z]:/.test(id) || id.startsWith('\0')) return null;
      if (id.startsWith('/@') || id.startsWith('virtual:')) return null;
      if (importer === undefined || importer.includes('node_modules')) return null;
      const resolved = await this.resolve(id, `${MAIN_SKY}/src/main.ts`, { ...options, skipSelf: true });
      return resolved;
    },
  };
}

/** `POST /save?name=x.png` (body: a data URL) writes docs/probes/img/x.png: a fallback for the screenshot. */
function saver(): Plugin {
  return {
    name: 'probe028-saver',
    configureServer(server: any) {
      server.middlewares.use('/save', (req: any, res: any) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '';
        if (!/^[\w.-]+\.png$/.test(name)) {
          res.statusCode = 400;
          res.end('bad name');
          return;
        }
        let body = '';
        req.on('data', (c: Buffer) => (body += c.toString()));
        req.on('end', () => {
          const q = new URL(req.url ?? '', 'http://x').searchParams.get('dir');
          const dir = q === 'rec' ? resolve(WT, 'prototype/card-writing/.vite/rec') : resolve(WT, 'docs/probes/img');
          mkdirSync(dir, { recursive: true });
          writeFileSync(resolve(dir, name), Buffer.from(body.replace(/^data:image\/png;base64,/, ''), 'base64'));
          res.end('ok');
        });
      });
    },
  };
}

export default {
  plugins: [mainModules(), saver()],
  resolve: { dedupe: ['three'] },
  server: {
    host: '127.0.0.1',
    port: 5176,
    strictPort: true,
    fs: { allow: [WT, MAIN_SKY, `${MAIN_SKY}/node_modules`, 'D:/Projects/AtlasReality/src/sky'] },
  },
  optimizeDeps: { entries: ['index.html'] },
};
