// C5 of docs/qa/F001-1.3.4-test-cases.en.md: a send kept by an older page (sessionStorage key without «.v2») is only looked up.
import { run, prob } from './lib.mjs';
const lookup = (reply) => [{ m: 'GET', re: 'by-submission', times: 5, reply }];
const note = (ageMs, key) => `if(!sessionStorage.getItem('__seeded')){sessionStorage.setItem('__seeded','1');sessionStorage.setItem(${JSON.stringify(key)},JSON.stringify({number:'0b8e4a3c-5d2f-4c1a-9e7b-3f6a1d2c4b5e',sent:{kind:'own',text:'Почему небо голубое?'},sentAt:Date.now()-${ageMs}}))}`;
const state = (p) => p.ev(`JSON.stringify({old:sessionStorage.getItem('atlas.pending-question'),oldDry:sessionStorage.getItem('atlas.pending-question.dry'),v2:sessionStorage.getItem('atlas.pending-question.v2'),v2dry:sessionStorage.getItem('atlas.pending-question.v2.dry')})`);
for (const [label, qs, key, age, reply] of [
  ['normal page, recent note, lookup 500', '?debug', 'atlas.pending-question', 5000, prob(500, 'internal-error', 'Что-то сломалось на сервисе')],
  ['dry page, recent note, lookup 500', '?dry&debug', 'atlas.pending-question.dry', 5000, prob(500, 'internal-error', 'Что-то сломалось на сервисе')],
  ['normal page, note older than 200 s, lookup 500', '?debug', 'atlas.pending-question', 250000, prob(500, 'internal-error', 'Что-то сломалось на сервисе')],
  ['normal page, recent note, lookup 404', '?debug', 'atlas.pending-question', 5000, prob(404, 'not-found', 'ответ не найден')],
]) {
  await run('C5 ' + label, qs, lookup(reply), async (p) => {
    await p.sleep(4000);
    console.log('text:', (await p.text()).slice(150, 420), '| Повторить:', await p.has('Повторить'));
    console.log('storage:', await state(p));
  }, { init: note(age, key) });
}
