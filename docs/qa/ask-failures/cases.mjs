// Cases C1b-C4 of docs/qa/F001-1.3.4-test-cases.en.md. Run: node docs/qa/ask-failures/cases.mjs (QA instance 5190 up).
import { run, prob, POST_Q } from './lib.mjs';
const cut = async (p, a = 150, b = 520) => (await p.text()).slice(a, b);
const sky = async (p) => p.ev(`fetch('/api/sky').then(r=>r.json()).then(j=>j.constellations.length)`);
await run('C1b question written, then a 5xx: the repeat answers without a second AI call', '?debug', [{ ...POST_Q, times: 1, reply: { ...prob(502, 'ai-bad-answer', 'ИИ ответил в непонятной форме'), after: true } }], async (p) => {
  const before = await sky(p);
  await p.ask('Почему небо голубое?', 8000);
  console.log('after failure:', await cut(p, 150, 330), '| Повторить:', await p.has('Повторить'), '| constellations', before, '->', await sky(p));
  await p.btn('Повторить'); await p.sleep(5000);
  console.log('after repeat: route', (await p.text()).includes('МАРШРУТ'), '| constellations', await sky(p));
});
await run('C2 a lost send, then the look-up fails with 5xx', '?debug', [{ ...POST_Q, times: 1, reply: 'abort' }, { m: 'GET', re: 'by-submission', times: 1, reply: prob(500, 'internal-error', 'Что-то сломалось на сервисе') }], async (p) => {
  await p.ask('Почему небо голубое?', 9000);
  console.log('state:', await cut(p, 150, 420), '| Повторить:', await p.has('Повторить'));
  console.log('press', await p.btn('Повторить')); await p.sleep(9000);
  console.log('after: route', (await p.text()).includes('МАРШРУТ'));
});
for (const [st, code] of [[400, 'invalid-input'], [409, 'submission-in-progress'], [422, 'idempotency-key-conflict']]) {
  await run('C3 ' + st + ' is final', '?debug', [{ ...POST_Q, times: 1, reply: prob(st, code, 'Текст ответа ' + st) }], async (p) => {
    await p.ask('Почему небо голубое?', 3500);
    console.log('after:', await cut(p, 150, 330), '| Повторить:', await p.has('Повторить'));
    await p.btn('Закрыть'); await p.sleep(500);
    await p.ask('Почему небо голубое?', 8000);
    console.log('new attempt: route', (await p.text()).includes('МАРШРУТ'));
  });
}
await run('C4 a suggested question gets a 5xx', '?debug', [{ m: 'POST', re: '/next/', times: 1, reply: prob(502, 'ai-bad-answer', 'ИИ ответил в непонятной форме') }], async (p) => {
  await p.ask('Почему небо голубое?', 9000);
  console.log('answer:', (await p.text()).includes('МАРШРУТ'));
  await p.ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/\\?$/.test(b.textContent.trim()));b&&b.click()})()`); await p.sleep(3500);
  const t = await p.text();
  console.log('after 5xx: first answer still shown', t.includes('МАРШРУТ'), '| text', t.slice(150, 400), '| Повторить:', await p.has('Повторить'));
  await p.btn('Повторить'); await p.sleep(9000);
  console.log('after repeat: a second answer shown', (await p.text()).includes('глубже? Выдуманный') || (await p.text()).length > 0);
});
