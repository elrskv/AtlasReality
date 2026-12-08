import { defineConfig, type Plugin } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Dev only: POST /__shot?name=x with a PNG data URL saves the canvas to prototype/graphics/shots/x.png,
// so the probe document gets full-size frames (window.__shot in the page).
const shots = (): Plugin => ({
  name: 'atlas-shots',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      const name = (new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? 'shot').replace(/[^\w-]/g, '');
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const dir = resolve(__dirname, 'shots');
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, `${name}.png`), Buffer.from(body.replace(/^data:image\/png;base64,/, ''), 'base64'));
        res.end('ok');
      });
    });
  },
});

// Probe 021: one static scene. Port 5084 listens on all addresses so the phone in the home
// network can open it (the firewall rule is prototype/service/tools/open_for_phone.ps1 -Port 5084).
export default defineConfig({
  base: './',
  plugins: [shots()],
  server: { host: '0.0.0.0', port: 5084, strictPort: true },
  preview: { host: '0.0.0.0', port: 5084, strictPort: true },
  build: { target: 'es2022', outDir: 'dist', chunkSizeWarningLimit: 2000 },
});
