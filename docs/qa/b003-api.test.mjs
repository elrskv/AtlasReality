// Black-box checks of spec B003 over HTTP. Not run yet (blind mode, journal §159).
// Run at below-normal priority, one worker:
//   QA_BASE=http://127.0.0.1:5191 QA_STAR=<id of a star without a card> node --test --test-concurrency=1 docs/qa/b003-api.test.mjs
// Writing cases also need QA_WRITE_BASE (qa-write, a freshly reset atlas_qa) and QA_WRITE_STAR; QA_SLOW_STAR is
// the plan's card-slow star. A case whose variable is missing is skipped. Only 5191 (QA_BASE) and 5190 (QA_WRITE_BASE) are accepted.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Read-only checks go to qa-replay (5191), writing checks to qa-write (5190). Never 5192: qa-ai uses the real AI (the author's subscription).
const PORT_OF = { QA_BASE: '5191', QA_WRITE_BASE: '5190' };
function base(name) {
  const value = process.env[name];
  if (!value) return undefined;
  assert.equal(new URL(value).port, PORT_OF[name], `${name}: only port ${PORT_OF[name]}`);
  return value.replace(/\/$/, '');
}
const READ = base('QA_BASE');
const WRITE = base('QA_WRITE_BASE');
const STAR = process.env.QA_STAR;
const WRITE_STAR = process.env.QA_WRITE_STAR;
const SLOW = process.env.QA_SLOW_STAR;
const skip = (...needs) => (needs.every(Boolean) ? false : 'environment not set');

const call = async (root, path, init) => {
  const response = await fetch(root + path, init);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};
const get = (root, id) => call(root, `/api/knowledge/${id}`);
const post = (root, id, tail = '') => call(root, `/api/knowledge/${id}/card${tail}`, { method: 'POST' });

function assertProblem(answer, status, code) {
  assert.equal(answer.status, status);
  assert.ok(String(answer.body.type).endsWith(code), `type ${answer.body.type} should end with ${code}`);
  assert.match(answer.body.detail, /[а-яё]/i);
}

function assertCard(body) {
  const { card, ways } = body;
  assert.ok(card?.description?.length > 0, 'a description');
  assert.doesNotMatch(card.description, /\[\[|\]\]/);
  assert.equal(card.verification, 'ai_created');
  assert.ok(ways.length >= 1 && ways.length <= 6, `1-6 ways, got ${ways.length}`);
  for (const way of ways) {
    assert.ok(way.family, 'family');
    assert.ok(way.label, 'label (the link kind); way.kind is the target knowledge kind and may be null');
    assert.ok(way.claim, 'claim');
    assert.ok([null, '', 'established', 'theory', 'hypothesis', 'interpretation'].includes(way.status ?? null));
  }
  let end = 0;
  for (const mention of card.mentions) {
    assert.ok(mention.start >= end, 'mentions are sorted and do not overlap');
    end = mention.start + mention.length;
    assert.ok(end <= card.description.length, 'a mention stays inside the text');
  }
}

test('B-07 unknown knowledge: 404 not-found', { skip: skip(READ) }, async () => {
  assertProblem(await post(READ, 999999999), 404, 'not-found');
});

test('B-35 «ещё» without a card: 404 card-missing', { skip: skip(READ, STAR) }, async () => {
  assertProblem(await post(READ, STAR, '/more'), 404, 'card-missing');
});

test('B-25 verification on a read-only instance: 409 verification-off', { skip: skip(READ, STAR) }, async () => {
  const answer = await post(READ, STAR, '/verification');
  // The spec orders no check between «no card» and «cannot write»; both refusals are read from it.
  assert.ok(answer.status === 409 || answer.status === 404, `got ${answer.status}`);
});

test('B-01 a dry card: shown, nothing kept', { skip: skip(READ, STAR) }, async () => {
  const before = (await get(READ, STAR)).body;
  assert.equal(before.card, null, 'QA_STAR must have no card');
  assert.equal(typeof before.cardWritingP50Seconds, 'number');
  const answer = await post(READ, STAR);
  assert.equal(answer.status, 200);
  assert.equal(answer.body.dry, true);
  assert.equal(answer.body.card.check, 'none');
  assert.equal(answer.body.card.extended, false);
  assertCard(answer.body);
  const after = (await get(READ, STAR)).body;
  assert.equal(after.card, null);
  assert.equal(after.cardWriting, false);
});

test('B-05 two writes at once: one 200, one 409', { skip: skip(WRITE, SLOW) }, async () => {
  const first = post(WRITE, SLOW);
  await new Promise((done) => setTimeout(done, 2000));
  assert.equal((await get(WRITE, SLOW)).body.cardWriting, true);
  assertProblem(await post(WRITE, SLOW), 409, 'card-in-progress');
  assert.equal((await first).status, 200);
});

test('B-02, B-04, B-16 a saved card is read back and not rewritten', { skip: skip(WRITE, WRITE_STAR) }, async () => {
  const first = await post(WRITE, WRITE_STAR);
  assert.equal(first.status, 200);
  assert.equal(first.body.dry, false);
  assertCard(first.body);
  assert.ok(['pending', 'deferred', 'done', 'failed'].includes(first.body.card.check), first.body.card.check);
  const read = (await get(WRITE, WRITE_STAR)).body;
  assert.deepEqual(read.ways.map((w) => w.to), first.body.ways.map((w) => w.to));
  const again = await post(WRITE, WRITE_STAR);
  assert.equal(again.status, 200);
  assert.equal(again.body.dry, false);
  assert.ok(again.body.card.description.length > 0);
});

test('B-30, B-31 «ещё» once', { skip: skip(WRITE, WRITE_STAR) }, async () => {
  const before = (await get(WRITE, WRITE_STAR)).body;
  const first = before.card.description;
  const more = await post(WRITE, WRITE_STAR, '/more');
  assert.equal(more.status, 200);
  assert.equal(more.body.card.extended, true);
  const text = more.body.card.description;
  // A second pass may have corrected the first paragraph in between, so only the shape is asserted.
  const paragraphs = text.split(/\n\n+/);
  assert.equal(paragraphs.length, 2);
  assert.ok(paragraphs[1].length <= first.length, 'the added paragraph is not longer than the card was');
  assert.ok(more.body.ways.length <= 8 && more.body.ways.length <= before.ways.length + 2);
  const again = await post(WRITE, WRITE_STAR, '/more');
  assert.equal(again.status, 200);
  assert.equal(again.body.card.description.split(/\n\n+/).length, 2);
});
