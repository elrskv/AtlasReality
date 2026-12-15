import { run, prob } from './lib.mjs';
const note = (ageMs) => `if(!sessionStorage.getItem('__seeded')){sessionStorage.setItem('__seeded','1');sessionStorage.setItem('atlas.pending-question',JSON.stringify({number:'0b8e4a3c-5d2f-4c1a-9e7b-3f6a1d2c4b5e',sent:{kind:'own',text:'Почему небо голубое?'},sentAt:Date.now()-${ageMs}}))}`;
await run('C5 note about to expire (196 s old), lookup 404', '?debug', [{ m: 'GET', re: 'by-submission', times: 9, reply: prob(404, 'not-found', 'ответ не найден') }], async (p) => {
  for (const t of [3000, 6000, 8000]) { await p.sleep(t); console.log('+', t, (await p.text()).slice(150, 330), '| Повторить:', await p.has('Повторить')); }
  console.log('storage', await p.ev(`JSON.stringify([sessionStorage.getItem('atlas.pending-question'), sessionStorage.getItem('atlas.pending-question.v2')])`));
}, { init: note(196000) });
