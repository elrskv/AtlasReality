// Fault injection for the question send, over headless Chrome: window.fetch of the page is wrapped and answers a planned 5xx/4xx or a lost send.
// Only the QA writing instance (5190). Not an autotest of the product: a driver for docs/qa/F001-1.3.4-test-cases.en.md.
import { open } from './cdp.mjs';
export const base = 'http://127.0.0.1:5190';
// plan items: {m:'POST'|'GET', re:'regex source of the path', times, reply:{status,ct,body}|'abort'}
export const run = async (name, qs, plan, body, opts = {}) => {
  console.log('=== ' + name);
  const p = await open(`${base}/${opts.pre ?? ''}`);
  await p.sleep(1500);
  const src = `(()=>{window.__plan=${JSON.stringify(plan)};window.__log=[];const f=window.fetch;window.fetch=async(input,init={})=>{const url=String(input&&input.url||input);const method=(init.method||(input&&input.method)||'GET').toUpperCase();const h=init.headers||{};const key=h['Idempotency-Key']||h['idempotency-key']||(h.get&&h.get('Idempotency-Key'))||'-';const path=url.replace(location.origin,'');if(/\\/api\\/(questions|trail)/.test(path)&&method!=='GET'||/by-submission/.test(path)){const hit=window.__plan.find(x=>x.times>0&&x.m===method&&new RegExp(x.re).test(path));window.__log.push((new Date()).toISOString().slice(17,23)+' '+method+' '+path+' key='+String(key).slice(0,8)+(hit?' <INJECTED '+(hit.reply==='abort'?'abort':hit.reply.status):''));if(hit){hit.times--;if(hit.reply.after){await f(input,init)}if(hit.reply==='abort')throw new TypeError('Failed to fetch');return new Response(hit.reply.body??'',{status:hit.reply.status,headers:{'Content-Type':hit.reply.ct||'application/problem+json'}})}}return f(input,init)}})()`;
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: src });
  if (opts.init) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: opts.init });
  await p.send('Page.navigate', { url: `${base}/${qs}` });
  await p.sleep(10000);
  p.text = async () => (await p.ev(`document.body.innerText`)).replace(/\s+/g, ' ');
  p.btn = (t) => p.ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(t)}));if(!b)return false;b.click();return true})()`);
  p.has = (t) => p.ev(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim().startsWith(${JSON.stringify(t)}))`);
  p.ask = async (t, wait = 3500) => {
    if (!(await p.ev(`!!document.querySelector('textarea, input[type=text]')`))) { await p.btn('Спросить'); await p.sleep(800); }
    await p.ev(`document.querySelector('textarea, input[type=text]').focus()`);
    await p.send('Input.insertText', { text: t });
    for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
    await p.sleep(wait);
  };
  p.log = () => p.ev(`window.__log.join('\\n  ')`);
  try { await body(p); } catch (e) { console.log('ERR', e.message); }
  console.log('calls:\n  ' + await p.log());
  p.close();
};
export const prob = (status, code, detail) => ({ status, body: JSON.stringify({ type: `https://atlas.local/problems/${code}`, title: code, status, detail }) });
export const POST_Q = { m: 'POST', re: '^/api/questions(\\?|$)' };
const cut = async (p, a = 150, b = 560) => (await p.text()).slice(a, b);
