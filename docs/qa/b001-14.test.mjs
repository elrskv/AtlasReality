// QA black-box tests for B001 1.4 (the dry-run refusal on an unmarked base, text normalisation, dry forms).
// Case IDs are those of docs/qa/B001-1.4-test-cases.en.md; checks that go beyond a case definition carry their own
// IDs (B1-13x). Cases that cannot be reached black-box are not here (see the run log).
// Needs three QA instances from one Deploy-Qa build:
//   qa-nomark 5193 (atlas_nomark, no copy mark, replay AI), qa-write 5190 (atlas_qa, marked, writes),
//   qa-replay 5191 (ForceDry on the marked atlas_qa).
// Never 5090 (the author's), never 5192 (qa-ai: the real AI costs the author's subscription).
// Run: node --test --test-concurrency=1 docs/qa/b001-14.test.mjs
// The suite writes only to atlas_qa (a marked copy, recreated from atlas_seed by Deploy-Qa -ResetDatabase).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const BASES = { nomark: 'http://127.0.0.1:5193', write: 'http://127.0.0.1:5190', replay: 'http://127.0.0.1:5191' };
for (const url of Object.values(BASES)) assert.ok(['5190', '5191', '5193'].includes(new URL(url).port), 'only qa-write, qa-replay, qa-nomark');

// One client = one cookie jar (the trail belongs to the `.atlas.session` cookie).
const client = (base) => {
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(BASES[base] + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) cookie = c.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  };
  return call;
};
const anon = (base) => client(base);
const K = () => ({ 'Idempotency-Key': randomUUID() });
const refused = (r, why) => {
  assert.equal(r.status, 403, why + ': ' + r.text.slice(0, 200));
  assert.equal(r.json.type, 'dry-run-forbidden', why);
  assert.equal(r.json.title, 'Пробный прогон запрещён', why);
  assert.equal(r.json.detail, 'Пробный прогон разрешён только на копии базы.', why);
};
const tag = () => ' ' + randomUUID().slice(0, 8);
const Q = 'Почему небо синее днём?';
const lookup = (call, key) => call('GET', '/api/questions/by-submission/' + key);

test('B1-01..04 the four dry addresses are refused on the unmarked base with the exact 403', async () => {
  const c = anon('nomark');
  refused(await c('POST', '/api/questions?dry=true', { question: Q }), 'B1-01 questions, no key');
  refused(await c('POST', '/api/questions/999999/next/1?dry=true', {}, K()), 'B1-02 next (a question that does not exist: the refusal comes first)');
  refused(await c('POST', '/api/trail/flights?dry=true', { to: 4201 }), 'B1-03 flights');
  refused(await c('POST', '/api/trail/back?dry=true', {}), 'B1-04 back');
});

test('B1-05 a refused number is not remembered; the lookup is 404 no-store', async () => {
  const c = anon('nomark'); const k = randomUUID();
  refused(await c('POST', '/api/questions?dry=true', { question: Q }, { 'Idempotency-Key': k }), 'questions');
  const r = await lookup(c, k);
  assert.equal(r.status, 404);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
});

test('B1-06 a non-UUID key with dry=true on the unmarked base is 403 (Q1 order)', async () => {
  refused(await anon('nomark')('POST', '/api/questions?dry=true', { question: Q }, { 'Idempotency-Key': 'not-a-uuid' }), 'bad key');
});

test('B1-07 over-long question with dry=true is 403, not 400 (refusal precedes validation)', async () => {
  const c = anon('nomark');
  refused(await c('POST', '/api/questions?dry=true', { question: 'а'.repeat(1001) }, K()), '1001 chars');
  refused(await c('POST', '/api/questions?dry=true', { question: 'а'.repeat(10000) }, K()), '10 000 chars');
});

test('B1-08 empty and blank question with dry=true is 403 (refusal precedes validation)', async () => {
  const c = anon('nomark');
  refused(await c('POST', '/api/questions?dry=true', { question: '' }, K()), 'empty');
  refused(await c('POST', '/api/questions?dry=true', { question: '    ' }, K()), 'spaces');
});

test('B1-130 (extra) a wrong body shape is 400 before the refusal (Q1)', async () => {
  const r = await anon('nomark')('POST', '/api/questions?dry=true', { question: 5 }, K());
  assert.equal(r.status, 400, r.text.slice(0, 200));
});

test('B1-131 (extra) the card addresses take dry too: refused on the unmarked base (clarification 29)', async () => {
  const c = anon('nomark');
  refused(await c('POST', '/api/knowledge/4201/card?dry=true', {}), 'card');
  refused(await c('POST', '/api/knowledge/4201/card/more?dry=true', {}), 'card/more');
  refused(await c('POST', '/api/knowledge/4201/card/verification?dry=true', {}), 'card/verification');
});

test('B1-41..45 order of refusals: foreign origin, media type, body, unknown address', async () => {
  const c = anon('nomark');
  const o = await c('POST', '/api/trail/flights?dry=true', { to: 4201 }, { Origin: 'http://example.org' });
  assert.equal(o.status, 403); assert.equal(o.json.type, 'forbidden-origin', 'B1-41');
  const t = await c('POST', '/api/questions?dry=true', 'text', { 'Content-Type': 'text/plain', ...K() });
  assert.equal(t.status, 415, 'B1-42: ' + t.text.slice(0, 120));
  const j = await c('POST', '/api/questions?dry=true', '{not json', K());
  assert.equal(j.status, 400, 'B1-43 not JSON');
  const u = await c('POST', '/api/nothing-here?dry=true', {});
  assert.equal(u.status, 404, 'B1-45 unknown address');
  const m = await c('PUT', '/api/questions?dry=true', {});
  assert.equal(m.status, 405, 'B1-45 PUT'); assert.ok(m.headers.get('allow'), 'Allow header');
});

test('B1-50..53 the forms of dry (Q2, corrected): true in any case is dry; false is normal; the rest is 400; GET ignores it', async () => {
  const c = anon('nomark');
  const flight = (q) => c('POST', '/api/trail/flights' + q, { to: 999999999 });
  assert.equal((await flight('?dry=false')).status, 404, 'B1-50 false is a normal request: the star does not exist');
  assert.equal((await flight('?dry=')).status, 400, 'B1-50 empty');
  assert.equal((await flight('?dry')).status, 400, 'B1-50 bare');
  assert.equal((await flight('?dry=TRUE')).status, 403, 'B1-51 TRUE');
  assert.equal((await flight('?dry=1')).status, 400, 'B1-51 1');
  assert.equal((await flight('?dry=yes')).status, 400, 'B1-51 yes');
  for (const path of ['/api/trail?dry=true', '/api/knowledge/4201?dry=true']) assert.notEqual((await c('GET', path)).status, 403, 'B1-52 ' + path);
  assert.equal((await c('GET', '/api/trail?dry=true')).status, 200, 'B1-52 trail');
  assert.equal((await flight('?dry=true&dry=true')).status, 400, 'B1-53 repeated');
  assert.equal((await flight('?dry=true&dry=false')).status, 400, 'B1-53 true then false');
  const w = anon('write');
  for (const path of ['/api/sky?dry=true', '/api/trail?dry=true', '/api/knowledge/4201?dry=true']) assert.equal((await w('GET', path)).status, 200, 'B1-52 on the marked copy ' + path);
});

test('B1-20 qa-write: a dry question answers as usual and writes nothing (the number is not remembered, the sky is unchanged)', async () => {
  const c = anon('write'); const k = randomUUID();
  const sky0 = await c('GET', '/api/sky');
  const r = await c('POST', '/api/questions?dry=true', { question: Q + tag() }, { 'Idempotency-Key': k });
  assert.equal(r.status, 200, r.text.slice(0, 200));
  assert.ok(r.json.answer && r.json.route?.length && r.json.next?.length === 3, 'answer, route and three next questions');
  assert.equal((await lookup(c, k)).status, 404, 'the dry number is not remembered');
  const sky1 = await c('GET', '/api/sky');
  assert.equal(JSON.stringify(sky1.json.constellations), JSON.stringify(sky0.json.constellations), 'no new constellation');
});

test('B1-21 qa-write: dry next, flights and back; nothing written; back returns to the previous position (one cookie)', async () => {
  const c = anon('write');
  const q = await c('POST', '/api/questions', { question: Q + tag() }, K());
  assert.equal(q.status, 200, q.text.slice(0, 160));
  const k = randomUUID();
  const sky0 = await c('GET', '/api/sky'); const visited0 = new Map(sky0.json.stars.map((s) => [s.id, s.visited]));
  const n = await c('POST', `/api/questions/${q.json.id}/next/1?dry=true`, {}, { 'Idempotency-Key': k });
  assert.equal(n.status, 200, 'next dry: ' + n.text.slice(0, 200));
  assert.equal((await lookup(c, k)).status, 404, 'the dry next number is not remembered');
  const f1 = await c('POST', '/api/trail/flights?dry=true', { to: 4201 });
  const f2 = await c('POST', '/api/trail/flights?dry=true', { to: 1097 });
  assert.equal(f1.status, 200); assert.equal(f2.status, 200);
  assert.equal(f2.json.trail.standingAt, 1097); assert.equal(f2.json.trail.cameFrom, 4201);
  const b = await c('POST', '/api/trail/back?dry=true', {});
  assert.equal(b.status, 200, 'back: ' + b.text.slice(0, 200));
  assert.equal(b.json.trail.standingAt, 4201, 'back to the previous position');
  const sky1 = await c('GET', '/api/sky');
  for (const s of sky1.json.stars) if (visited0.has(s.id)) assert.equal(s.visited, visited0.get(s.id), 'no visit written for star ' + s.id);
});

test('B1-22, B1-23 qa-replay (ForceDry): ordinary requests and dry=true both answer, and nothing is remembered; B1-33 positive control', async () => {
  const c = anon('replay');
  assert.equal((await c('GET', '/api/sky')).status, 200, 'B1-33 replay');
  assert.equal((await anon('write')('GET', '/api/sky')).status, 200, 'B1-33 write');
  const k1 = randomUUID(); const k2 = randomUUID();
  const a = await c('POST', '/api/questions', { question: Q + tag() }, { 'Idempotency-Key': k1 });
  assert.equal(a.status, 200, 'B1-22 ask: ' + a.text.slice(0, 160));
  assert.equal((await lookup(c, k1)).status, 404, 'B1-22 ForceDry keeps nothing');
  const n = await c('POST', `/api/questions/${a.json.id}/next/1`, {}, K());
  assert.ok([200, 404].includes(n.status), 'B1-22 next: ' + n.status);
  const f = await c('POST', '/api/trail/flights', { to: 4201 }); assert.equal(f.status, 200, 'B1-22 flight');
  const f2 = await c('POST', '/api/trail/flights', { to: 1097 }); assert.equal(f2.status, 200);
  const b = await c('POST', '/api/trail/back', {}); assert.equal(b.status, 200, 'B1-22 back'); assert.equal(b.json.trail.standingAt, 4201);
  const d = await c('POST', '/api/questions?dry=true', { question: Q + tag() }, { 'Idempotency-Key': k2 });
  assert.equal(d.status, 200, 'B1-23 dry=true as well: ' + d.text.slice(0, 160));
  assert.equal((await lookup(c, k2)).status, 404);
  assert.equal((await c('POST', '/api/trail/flights?dry=true', { to: 4201 })).status, 200, 'B1-23 flight dry');
});

// ---- text normalisation (TD-41) -------------------------------------------------------------------------------
const ask = (call, text, key = randomUUID()) => call('POST', '/api/questions', { question: text }, { 'Idempotency-Key': key });
const stored = async (call, key) => (await lookup(call, key)).json?.question;

test('B1-60..62 a spelling with a zero width space: stored "аб", the same number repeated with an equivalent spelling is 200 with the same id, a different text is 422', async () => {
  const c = anon('write'); const t = tag(); const k = randomUUID();
  const a = await ask(c, 'а​б' + t, k);
  assert.equal(a.status, 200, a.text.slice(0, 160));
  assert.equal(a.json.question, 'аб' + t, 'B1-60 stored text');
  assert.equal(await stored(c, k), 'аб' + t, 'B1-60 read back through GET by-submission');
  const plain = await ask(c, 'аб' + t, k);
  assert.equal(plain.status, 200, 'B1-61 ' + plain.text.slice(0, 160)); assert.equal(plain.json.id, a.json.id, 'B1-61 same id');
  const again = await ask(c, 'а​б' + t, k);
  assert.equal(again.status, 200, 'B1-62 equivalent spelling'); assert.equal(again.json.id, a.json.id, 'B1-62 same id');
  const other = await ask(c, 'а б' + t, k);
  assert.equal(other.status, 422, 'B1-62 a different text under the same number'); assert.equal(other.json.type, 'submission-mismatch');
});

test('B1-63, B1-64 NFD "ёж" is stored NFC; a format character between a letter and its combining mark is removed first', async () => {
  const c = anon('write'); const t = tag(); const k1 = randomUUID(); const k2 = randomUUID();
  const a = await ask(c, 'ёж' + t, k1);
  assert.equal(a.status, 200, a.text.slice(0, 160));
  assert.equal(a.json.question, 'ёж' + t, 'B1-63 NFC'); assert.equal(await stored(c, k1), 'ёж' + t, 'B1-63 a single code point U+0451 after the read back');
  const b = await ask(c, 'е​̈ж' + t, k2);
  assert.equal(b.status, 200, b.text.slice(0, 160));
  assert.equal(b.json.question, 'ёж' + t, 'B1-64'); assert.equal(await stored(c, k2), 'ёж' + t, 'B1-64 read back');
});

test('B1-65 the NFC, the NFD and the zero-width variants of "ёж" share one fingerprint under one number', async () => {
  const c = anon('write'); const t = tag(); const k = randomUUID();
  const first = await ask(c, 'ёж' + t, k); assert.equal(first.status, 200, first.text.slice(0, 160));
  for (const v of ['ёж' + t, 'е​̈ж' + t]) { const r = await ask(c, v, k); assert.equal(r.status, 200, r.text.slice(0, 160)); assert.equal(r.json.id, first.json.id); }
});

test('B1-66 tab, line feed, carriage return and U+0085 between words become single spaces', async () => {
  const c = anon('write'); const t = tag(); const k = randomUUID();
  const r = await ask(c, 'Почему\tнебо\nсинее\rднём\u0085сегодня' + t, k);
  assert.equal(r.status, 200, r.text.slice(0, 160)); assert.equal(r.json.question, 'Почему небо синее днём сегодня' + t);
  assert.equal(await stored(c, k), 'Почему небо синее днём сегодня' + t);
});

test('B1-67 non-breaking space, thin space, U+2028 and U+2029 become single plain spaces', async () => {
  const c = anon('write'); const t = tag(); const k = randomUUID();
  const r = await ask(c, 'Почему небо синее днём сегодня' + t, k);
  assert.equal(r.status, 200, r.text.slice(0, 160));
  console.log('   B1-67 stored:', JSON.stringify(r.json.question));
  assert.equal(r.json.question, 'Почему небо синее днём сегодня' + t);
});

test('B1-132 (extra) zero width joiner, BOM, ends trimmed, a control character as a blank', async () => {
  const c = anon('write'); const t = tag();
  const cases = [['а‍б' + t, 'аб' + t], ['а﻿б' + t, 'аб' + t], ['   Почему небо' + t + '   ', 'Почему небо' + t], ['Почему\u0001небо' + t, 'Почему небо' + t]];
  for (const [raw, want] of cases) { const r = await ask(c, raw); assert.equal(r.status, 200, r.text.slice(0, 160)); assert.equal(r.json.question, want); }
});

test('B1-133 (extra) only zero-width characters is an empty question: 400 invalid-input (Q3)', async () => {
  const r = await ask(anon('write'), '​‍﻿');
  assert.equal(r.status, 400); assert.equal(r.json.type, 'invalid-input');
});

test('B1-134 (extra) a lone surrogate escape over HTTP is 400 (Q4)', async () => {
  const r = await anon('write')('POST', '/api/questions', '{"question":"а\\ud800б длинный вопрос"}', K());
  assert.equal(r.status, 400, r.text.slice(0, 160));
});

test('B1-135 (extra, backend fix a80c8c3) U+FFFE inside a question is 200 with and without a key and is stored as U+FFFD', async () => {
  const c = anon('write'); const t = tag();
  const withKey = randomUUID();
  const a = await ask(c, 'а￾б' + t, withKey);
  assert.equal(a.status, 200, 'with key: ' + a.text.slice(0, 160)); assert.equal(a.json.question, 'а�б' + t);
  assert.equal(await stored(c, withKey), 'а�б' + t, 'read back');
  const b = await c('POST', '/api/questions', { question: 'в￾г' + t });
  assert.equal(b.status, 200, 'without key: ' + b.text.slice(0, 160)); assert.equal(b.json.question, 'в�г' + t);
});

test('B1-110, B1-111 empty or over-long input is 400 invalid-input and never cut', async () => {
  const c = anon('write');
  for (const bad of ['', '   ', '\t\n', 'а'.repeat(1001), 'а'.repeat(10000)]) { const r = await ask(c, bad); assert.equal(r.status, 400, JSON.stringify(bad.slice(0, 12)) + ' ' + r.status); assert.equal(r.json.type, 'invalid-input'); }
  assert.equal((await c('POST', '/api/questions', {}, K())).status, 400, 'missing field');
  assert.equal((await c('POST', '/api/questions', { question: null }, K())).status, 400, 'null');
});

// ---- OpenAPI (criterion 21) -----------------------------------------------------------------------------------
const dryOps = [
  ['/api/questions', 'post'], ['/api/questions/{id}/next/{n}', 'post'], ['/api/trail/flights', 'post'], ['/api/trail/back', 'post'],
  ['/api/knowledge/{id}/card', 'post'], ['/api/knowledge/{id}/card/more', 'post'], ['/api/knowledge/{id}/card/verification', 'post'],
];
test('B1-90 all seven operations that take dry describe both 403 codes with an example of each', async () => {
  const doc = JSON.parse((await anon('write')('GET', '/openapi/v1.json')).text);
  for (const [path, method] of dryOps) {
    const op = doc.paths[path]?.[method];
    assert.ok(op, path + ' exists');
    const r403 = op.responses['403'];
    assert.ok(r403, path + ' documents 403');
    assert.ok(r403.description.includes('forbidden-origin') && r403.description.includes('dry-run-forbidden'), path + ' description names both codes: ' + r403.description);
    const ex = r403.content?.['application/problem+json']?.examples ?? {};
    assert.equal(ex['forbidden-origin']?.value?.type, 'forbidden-origin', path + ' example forbidden-origin');
    assert.equal(ex['dry-run-forbidden']?.value?.type, 'dry-run-forbidden', path + ' example dry-run-forbidden');
    assert.equal(ex['dry-run-forbidden']?.value?.title, 'Пробный прогон запрещён', path);
  }
});

test('B1-91 the addresses that do not take dry name no dry-run-forbidden', async () => {
  const doc = JSON.parse((await anon('write')('GET', '/openapi/v1.json')).text);
  for (const [path, item] of Object.entries(doc.paths)) for (const [method, op] of Object.entries(item)) {
    if (dryOps.some(([p, m]) => p === path && m === method)) continue;
    const d = JSON.stringify(op.responses?.['403'] ?? {});
    assert.ok(!d.includes('dry-run-forbidden'), method + ' ' + path + ' must not name dry-run-forbidden');
  }
});
