// B003 flow checks on the writing QA instance (qa-write 5190, replay AI, freshly reset atlas_qa). Each star is used once per database.
// Stars and branches: src/Atlas.Tests/replay/README.md on the card branch. Run:
//   QA_WRITE_BASE=http://127.0.0.1:5190 node --test --test-concurrency=1 docs/qa/b003-flow.test.mjs
// QA_LONG=1 adds the 180-second timeout case. Only qa-write 5190 is accepted.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const root = process.env.QA_WRITE_BASE?.replace(/\/$/, '');
// Writes are needed, so only the qa-write origin (5190): 5192 is qa-ai (ForceDry, the real AI, spends the author's subscription).
if (root) assert.equal(new URL(root).port, '5190', 'only qa-write on 5190');
const skip = root ? false : 'QA_WRITE_BASE not set';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (path, method = 'GET') => {
  const response = await fetch(root + path, { method });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};
const get = (id) => call(`/api/knowledge/${id}`);
const card = (id, tail = '') => call(`/api/knowledge/${id}/card${tail}`, 'POST');
const problem = (a, status, code) => {
  assert.equal(a.status, status);
  assert.ok(String(a.body.type).endsWith(code), `${a.body.type} should end with ${code}`);
  assert.match(a.body.detail, /[а-яё]/i);
};
const untilCheck = async (id, wanted, seconds) => {
  for (let i = 0; i < seconds; i += 3) {
    const k = (await get(id)).body;
    if (wanted.includes(k.card?.check)) return k;
    await sleep(3000);
  }
  return (await get(id)).body;
};

test('B-09 a broken AI answer: 502 ai-bad-answer, nothing written', { skip }, async () => {
  problem(await card(261), 502, 'ai-bad-answer');
  const k = (await get(261)).body;
  assert.equal(k.card, null);
  assert.equal(k.cardWriting, false);
});

test('B-09b the retry (replay card-retry; beyond the table): the first call 502, the second a card', { skip }, async () => {
  problem(await card(310), 502, 'ai-bad-answer');
  const second = await card(310);
  assert.equal(second.status, 200);
  assert.equal(second.body.dry, false);
});

test('B-06 an invented name becomes a knowledge of the AI that can be read', { skip }, async () => {
  const answer = await card(645);
  assert.equal(answer.status, 200);
  const invented = answer.body.ways.find((w) => /Старикова/.test(w.name));
  assert.ok(invented, 'the invented way is in the answer');
  assert.equal(typeof invented.to, 'number');
  const read = await get(invented.to);
  assert.equal(read.status, 200);
  assert.equal(read.body.origin, 'ai');
  assert.equal(read.body.card, null);
});

test('B-16 mentions point at the plain text and at a knowledge', { skip }, async () => {
  const k = (await get(645)).body;
  assert.ok(k.card.mentions.length > 0, 'the card-any text has mentions');
  for (const m of k.card.mentions) {
    assert.ok(m.start >= 0 && m.length > 0 && m.start + m.length <= k.card.description.length);
    assert.equal((await get(m.to)).status, 200);
  }
});

test('B-20 the second pass lifts a card and corrects it (Электричество 1093)', { skip }, async () => {
  const written = await card(1093); // the card may exist already (the first autotest wrote it): then the answer is the saved one
  assert.equal(written.status, 200);
  const done = await untilCheck(1093, ['done', 'failed'], 90);
  assert.equal(done.card.check, 'done');
  assert.equal(done.card.verification, 'ai_verified');
  assert.ok(done.card.description.includes('1752') && !done.card.description.includes('1900'), 'the recorded edit is applied');
  assert.equal(done.card.corrections.length, 2);
  assert.ok(done.ways.length < 4, 'the link withdrawn by the second pass is gone (4 were written)');
});

test('B-25 (verified card) a manual re-check answers 200 without a body', { skip }, async () => {
  const again = await call('/api/knowledge/1093/card/verification', 'POST');
  assert.equal(again.status, 200);
  assert.equal(again.body, null);
});

test('B-23 a failed second pass leaves the card as it was (Звезда 600728)', { skip }, async () => {
  const written = await card(600728);
  const after = await untilCheck(600728, ['done', 'failed'], 90);
  assert.equal(after.card.check, 'failed');
  assert.equal(after.card.verification, 'ai_created');
  assert.equal(after.card.description, written.body.card.description);
});

test('B-24 a manual re-check of a failed card is queued with 202', { skip }, async () => {
  const again = await call('/api/knowledge/600728/card/verification', 'POST');
  assert.equal(again.status, 202);
});

test('B-25 (no card) verification without a card: 404', { skip }, async () => {
  const a = await call('/api/knowledge/220/card/verification', 'POST');
  assert.equal(a.status, 404);
  assert.match(String(a.body.type), /card-missing|not-found/);
});

test('B-29 a card with every link withdrawn has no ways (Приливное замедление 2132571)', { skip }, async () => {
  await card(2132571);
  const after = await untilCheck(2132571, ['done', 'failed'], 90);
  assert.equal(after.card.check, 'done');
  assert.equal(after.ways.length, 0);
});

test('B-08 a timeout: 504 ai-timeout at 180 s', { skip: skip || !process.env.QA_LONG && 'QA_LONG not set', timeout: 240000 }, async () => {
  problem(await card(220), 504, 'ai-timeout');
  assert.equal((await get(220)).body.card, null);
});
