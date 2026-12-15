// QA black-box tests for B001 1.4 (the dry-run refusal on an unmarked base, text normalisation, dry forms).
// Needs three QA instances from one Deploy-Qa build:
//   qa-nomark 5193 (atlas_nomark, no copy mark, replay AI), qa-write 5190 (atlas_qa, marked, writes),
//   qa-replay 5191 (ForceDry on the marked atlas_qa).
// Never 5090 (the author's), never 5192 (qa-ai: the real AI costs the author's subscription).
// Run: node --test --test-concurrency=1 docs/qa/b001-14.test.mjs
// The suite writes only to atlas_qa (marked copy, recreated from atlas_seed by Deploy-Qa -ResetDatabase).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const BASES = { nomark: 'http://127.0.0.1:5193', write: 'http://127.0.0.1:5190', replay: 'http://127.0.0.1:5191' };
for (const [, url] of Object.entries(BASES)) assert.ok(['5190', '5191', '5193'].includes(new URL(url).port), 'only qa-write, qa-replay, qa-nomark');

const call = async (base, method, path, body, headers = {}) => {
  const res = await fetch(BASES[base] + path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
};
const key = () => ({ 'Idempotency-Key': randomUUID() });
const refused = (r, why) => {
  assert.equal(r.status, 403, why + ': ' + r.text.slice(0, 200));
  assert.equal(r.json.type, 'dry-run-forbidden', why);
  assert.equal(r.json.title, 'Пробный прогон запрещён', why);
  assert.equal(r.json.detail, 'Пробный прогон разрешён только на копии базы.', why);
};
const Q = 'Почему небо синее днём?';

test('B1-01..04 the four dry addresses are refused on the unmarked base with the exact 403', async () => {
  refused(await call('nomark', 'POST', '/api/questions?dry=true', { question: Q }), 'questions');
  refused(await call('nomark', 'POST', '/api/questions?dry=true', { question: Q }, key()), 'questions with key');
  refused(await call('nomark', 'POST', '/api/questions/1/next/1?dry=true', {}, key()), 'next');
  refused(await call('nomark', 'POST', '/api/trail/flights?dry=true', { to: 4201 }), 'flights');
  refused(await call('nomark', 'POST', '/api/trail/back?dry=true', {}), 'back');
});

test('B1-05 a refused number is not remembered; the answer of the lookup is 404 no-store', async () => {
  const k = randomUUID();
  refused(await call('nomark', 'POST', '/api/questions?dry=true', { question: Q }, { 'Idempotency-Key': k }), 'questions');
  const r = await call('nomark', 'GET', '/api/questions/by-submission/' + k);
  assert.equal(r.status, 404);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
});

test('B1-06 order: a non-UUID key with dry=true on the unmarked base is 403 (Q1)', async () => {
  refused(await call('nomark', 'POST', '/api/questions?dry=true', { question: Q }, { 'Idempotency-Key': 'not-a-uuid' }), 'bad key');
});

test('B1-07 order: a wrong body shape is 400 before the refusal (Q1)', async () => {
  const r = await call('nomark', 'POST', '/api/questions?dry=true', { question: 5 }, key());
  assert.equal(r.status, 400, r.text.slice(0, 200));
});

test('B1-08 the card addresses take dry too: refused on the unmarked base (clarification 29)', async () => {
  refused(await call('nomark', 'POST', '/api/knowledge/4201/card?dry=true', {}), 'card');
  refused(await call('nomark', 'POST', '/api/knowledge/4201/card/more?dry=true', {}), 'card/more');
  refused(await call('nomark', 'POST', '/api/knowledge/4201/card/verification?dry=true', {}), 'card/verification');
});

test('B1-50..53 the forms of dry (Q2): true in any case is dry; false is normal; the rest is 400; GET ignores it', async () => {
  const flight = (q) => call('nomark', 'POST', '/api/trail/flights' + q, { to: 999999999 });
  assert.equal((await flight('?dry=true')).status, 403);
  assert.equal((await flight('?dry=TRUE')).status, 403);
  assert.equal((await flight('?dry=True')).status, 403);
  assert.equal((await flight('?dry=false')).status, 404, 'false is a normal request: the star does not exist');
  for (const bad of ['?dry', '?dry=', '?dry=1', '?dry=yes', '?dry=0']) assert.equal((await flight(bad)).status, 400, bad);
  const rep = await flight('?dry=true&dry=true');
  assert.ok([400, 403].includes(rep.status), 'repeated dry: record the code, got ' + rep.status);
  console.log('   repeated dry=true&dry=true ->', rep.status, '| dry=true&dry=false ->', (await flight('?dry=true&dry=false')).status);
  const g = await call('nomark', 'GET', '/api/trail?dry=true');
  assert.equal(g.status, 200, 'GET ignores dry');
});

test('B1-20 the marked copy keeps working: dry=true is a dry run on qa-write', async () => {
  const q = await call('write', 'POST', '/api/questions?dry=true', { question: Q + ' ' + randomUUID().slice(0, 8) }, key());
  assert.equal(q.status, 200, q.text.slice(0, 200));
  const f = await call('write', 'POST', '/api/trail/flights?dry=true', { to: 4201 });
  assert.equal(f.status, 200, f.text.slice(0, 200));
  const b = await call('write', 'POST', '/api/trail/back?dry=true', {});
  assert.ok([200, 404, 409].includes(b.status), 'back: ' + b.status);
});

test('B1-21 qa-replay (ForceDry on a marked copy) answers; its dry=true is accepted', async () => {
  const r = await call('replay', 'GET', '/api/sky');
  assert.equal(r.status, 200);
  const q = await call('replay', 'POST', '/api/questions', { question: Q + ' ' + randomUUID().slice(0, 8) }, key());
  assert.equal(q.status, 200, q.text.slice(0, 200));
});

test('B1-60.. the stored question text is the canonical form (TD-41)', async () => {
  const mk = async (raw) => {
    const r = await call('write', 'POST', '/api/questions', { question: raw }, key());
    return r;
  };
  const tag = ' ' + randomUUID().slice(0, 8);
  const cases = [
    ['zero width space', 'а​б' + tag, 'аб' + tag],
    ['zero width joiner', 'а‍б' + tag, 'аб' + tag],
    ['BOM inside', 'а﻿б' + tag, 'аб' + tag],
    ['NFD to NFC', 'Почему ёлка' + tag, 'Почему ёлка' + tag],
    ['blanks collapse', 'Почему   небо\t\nсинее' + tag, 'Почему небо синее' + tag],
    ['no-break space', 'Почему небо' + tag, 'Почему небо' + tag],
    ['ends trimmed', '   Почему небо' + tag + '   ', 'Почему небо' + tag],
    ['control char is a blank', 'Почему\u0001небо' + tag, 'Почему небо' + tag],
  ];
  for (const [name, raw, want] of cases) {
    const r = await mk(raw);
    assert.equal(r.status, 200, name + ': ' + r.text.slice(0, 160));
    assert.equal(r.json.question, want, name);
  }
});

test('B1-65 only zero-width characters is an empty question: 400 invalid-input (Q3)', async () => {
  const r = await call('write', 'POST', '/api/questions', { question: '​‍﻿' }, key());
  assert.equal(r.status, 400);
  assert.equal(r.json.type, 'invalid-input');
});

test('B1-66 a lone surrogate over HTTP is 400 (Q4: the JSON parser rejects it)', async () => {
  const r = await call('write', 'POST', '/api/questions', '{"question":"а\\ud800б длинный вопрос"}', key());
  assert.equal(r.status, 400, r.text.slice(0, 160));
});

test('B1-67 over-long raw text is 400, never cut (length is checked on the raw text)', async () => {
  const r = await call('write', 'POST', '/api/questions', { question: 'а'.repeat(20000) }, key());
  assert.equal(r.status, 400);
});

test('B1-90 OpenAPI documents the 403 on the dry addresses (criterion 21)', async () => {
  const doc = JSON.parse((await call('write', 'GET', '/openapi/v1.json')).text);
  const need = [
    ['/api/questions', 'post'], ['/api/trail/flights', 'post'], ['/api/trail/back', 'post'],
    ['/api/knowledge/{id}/card', 'post'], ['/api/knowledge/{id}/card/more', 'post'], ['/api/knowledge/{id}/card/verification', 'post'],
  ];
  for (const [path, method] of need) {
    const op = doc.paths[path]?.[method];
    assert.ok(op, path + ' exists');
    assert.ok(op.responses['403'], path + ' documents 403: ' + Object.keys(op.responses).join(','));
  }
});
