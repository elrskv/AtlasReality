// BUG-017: on a ?dry page the answer's constellation must be drawn and flyable (F001 criterion 11).
// Not run yet (blind mode, journal §159). Starts a headless Chrome: run only when rendering is allowed.
// Needs a database without the replay route's stars. Usage: node bug017-dry-constellation.mjs http://127.0.0.1:5191
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [base] = process.argv.slice(2);
if (!['5190', '5191'].includes(new URL(base).port)) throw new Error('QA instances only');
const port = 9333 + Math.floor(Math.random() * 500);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'qa-chr-'))}`, '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-webgpu', '--window-size=1600,900', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, got) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` :: ${got}`}`); if (!ok) failed++; };
try {
  let targets;
  for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(); const writes = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result ?? m.error); pending.delete(m.id); }
    if (m.method === 'Network.requestWillBeSent' && m.params.request.method === 'POST') writes.push(m.params.request.url);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
  await send('Page.enable'); await send('Network.enable');
  await send('Page.navigate', { url: `${base}/?dry&debug` });
  await sleep(12000);
  // the sky is a canvas: count the route links the debug hook reports (atlasLinks().routes)
  const names = () => ev(`(()=>{const r=window.atlasLinks&&window.atlasLinks().routes;return Array.isArray(r)?r.map(x=>JSON.stringify(x)):(r&&typeof r==='object'?Object.keys(r):[])})()`);
  const before = await names();
  if (!(await ev(`!!document.querySelector('textarea, input[type=text]')`))) {
    await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Спросить').click()`);
    await sleep(800);
  }
  await ev(`document.querySelector('textarea, input[type=text]').focus()`);
  await send('Input.insertText', { text: 'Почему море солёное?' });
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
  await sleep(10000);
  const after = await names();
  check('the answer window says it is a trial', await ev(`document.body.innerText.includes('пробный прогон')`), 'no mark');
  check('new route links are in the sky', after.filter((n) => !before.includes(n)).length > 0, JSON.stringify({ before: before.length, after: after.length }));
  check('every writing call is dry', writes.every((u) => u.includes('dry=true')), writes.join(' '));
  ws.close();
} finally {
  chrome.kill();
}
process.exit(failed ? 1 : 0);
