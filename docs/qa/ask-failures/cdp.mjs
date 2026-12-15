import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function open(url, size = '1600,900', extra = []) {
  const port = 9333 + Math.floor(Math.random() * 500);
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'qa-chr-'))}`, '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-webgpu', `--window-size=${size}`, ...extra, 'about:blank'], { stdio: 'ignore' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let targets;
  for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(); const reqs = []; const handlers = {};
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? m.error); pending.delete(m.id); }
    if (m.method && handlers[m.method]) handlers[m.method](m.params);
    if (m.method === 'Network.requestWillBeSent') reqs.push({ m: m.params.request.method, u: m.params.request.url });
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }))?.result?.value;
  await send('Page.enable'); await send('Network.enable');
  await send('Page.navigate', { url });
  return { send, ev, reqs, sleep, on: (m, f) => { handlers[m] = f; }, close: () => { try { ws.close(); } catch {} chrome.kill(); } };
}
