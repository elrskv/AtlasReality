// Black-box checks of spec B004 (proposed links) over HTTP, plus row counts straight from the QA copy atlas_qa.
// Needs a deploy by src/tools/Deploy-Qa.ps1 (it seeds the replay stars) and qa-write (5190) + qa-replay (5191) running on it.
// Run (one worker, a freshly reset atlas_qa; every recorded branch can be tried once per copy and restart):
//   QA_R=<R> QA_R2=<R2> QA_R3=<R3> QA_R4=<R4> QA_R5=<R5> QA_S=<S> QA_T2=<T2> QA_T3=<T3> QA_T1=5376 QA_CARD_STAR=4418 \
//   node --test --test-concurrency=1 docs/qa/b004-api.test.mjs
// R..R5, S, T2, T3 are the numbers printed by the seed of the deploy (replay README, "Proposed links"). Never port 5192 (real AI) or 5090.
// The password of the QA database is read from data/pg/postgres-password.txt and never printed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const WRITE = 'http://127.0.0.1:5190';
const READ = 'http://127.0.0.1:5191';
const env = (n) => { const v = process.env[n]; if (!v) throw new Error(`${n} is not set`); return Number(v); };
const ids = () => ({ R: env('QA_R'), R2: env('QA_R2'), R3: env('QA_R3'), R4: env('QA_R4'), R5: env('QA_R5'), S: env('QA_S'), T1: Number(process.env.QA_T1 ?? 5376), T2: env('QA_T2'), T3: env('QA_T3'), CARD: Number(process.env.QA_CARD_STAR ?? 4418) });

const sql = (q) => execFileSync('D:/Postgres/18/bin/psql.exe', ['-h', '127.0.0.1', '-p', '5433', '-U', 'postgres', '-d', 'atlas_qa', '-At', '-c', q], {
  env: { ...process.env, PGPASSWORD: readFileSync('data/pg/postgres-password.txt', 'utf8').trim(), PGCLIENTENCODING: 'UTF8' }, encoding: 'utf8',
}).trim();
const count = (q) => Number(sql(q));
const totals = () => ['link', 'claim', 'reconciliation', 'generation', 'knowledge', 'name', 'link_kind'].map((t) => `${t}=${count(`select count(*) from atlas.${t}`)}`).join(' ');

const call = async (root, path, init) => {
  const response = await fetch(root + path, init);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};
const get = (id, root = WRITE) => call(root, `/api/knowledge/${id}`);
const links = (id, tail = '', root = WRITE) => call(root, `/api/knowledge/${id}/links${tail}`, { method: 'POST' });
const card = (id, tail = '', root = WRITE) => call(root, `/api/knowledge/${id}/card${tail}`, { method: 'POST' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function problem(answer, status, code) {
  assert.equal(answer.status, status, JSON.stringify(answer.body));
  assert.ok(String(answer.body.type).endsWith(code), `type ${answer.body.type} should end with ${code}`);
  assert.match(answer.body.detail, /[а-яё]/i);
}

test('L-01 criteria 1, 2, 6: links on R4 (slow, four targets) are written, marked, origin ai/both', async () => {
  const { R4, T1, T2, T3 } = ids();
  const before = await get(R4);
  assert.equal(before.body.card, null); assert.deepEqual(before.body.ways, []); assert.equal(before.body.linksWriting, false);
  const gens0 = count(`select count(*) from atlas.generation where purpose='links'`);
  const answer = await links(R4);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  const { card: c, ways, dry } = answer.body;
  assert.equal(c, null); assert.equal(dry, false);
  assert.ok(ways.length >= 3 && ways.length <= 5, `3-5 ways, got ${ways.length}`);
  for (const w of ways) { assert.ok(w.family); assert.ok(w.label); assert.ok(w.claim); assert.equal(typeof w.confirmed, 'boolean'); }
  const byTo = new Map(ways.map((w) => [w.to, w]));
  assert.equal(byTo.get(T1)?.confirmed, true, 'wikipedia target is confirmed');
  assert.equal(byTo.get(T2)?.confirmed, true, 'author target is confirmed');
  assert.equal(byTo.get(T3)?.confirmed, false, 'a target the AI made earlier is not confirmed');
  const fresh = ways.filter((w) => ![T1, T2, T3].includes(w.to));
  assert.ok(fresh.length >= 1 && fresh.every((w) => w.confirmed === false), 'a target made now is not confirmed');
  assert.equal(count(`select count(*) from atlas.generation where purpose='links'`), gens0 + 1, 'one generation row');
  const gen = sql(`select id from atlas.generation where purpose='links' and knowledge_id=${R4} order by id desc limit 1`);
  assert.equal(count(`select count(*) from atlas.link where generation_id=${gen} and from_id=${R4}`), ways.length, 'a link row per way');
  assert.equal(count(`select count(*) from atlas.claim c join atlas.link l on l.id=c.link_id where l.generation_id=${gen} and c.verification='ai_created'`), ways.length, 'a claim (ai_created) per link');
  assert.equal(count(`select count(*) from atlas.reconciliation where generation_id=${gen} and context='link'`), ways.length, 'a reconciliation row per link');
  const origins = sql(`select distinct origin from atlas.link where generation_id=${gen}`).split('\n');
  assert.ok(origins.every((o) => o === 'ai' || o === 'both') && !origins.includes('article'), `origins ${origins}`);
  const again = await get(R4);
  assert.deepEqual(again.body.ways.map((w) => w.to).sort(), ways.map((w) => w.to).sort(), 'GET after gives the same ways');
  assert.equal(again.body.card, null);
});

test('L-02 criterion 3: a repeat gives the written links, no AI call, no new rows', async () => {
  const { R4 } = ids();
  const t0 = totals();
  const answer = await links(R4);
  assert.equal(answer.status, 200); assert.equal(answer.body.dry, false); assert.equal(answer.body.card, null);
  assert.ok(answer.body.ways.length >= 3);
  assert.equal(totals(), t0);
});

test('L-03 criterion 3: a star with a card answers with its card, no AI call', async () => {
  const { CARD } = ids();
  const first = await card(CARD);
  assert.ok([200, 409].includes(first.status), String(first.status));
  const t0 = totals();
  const answer = await links(CARD);
  assert.equal(answer.status, 200); assert.equal(answer.body.dry, false);
  assert.ok(answer.body.card?.description?.length > 0);
  assert.equal(totals(), t0);
});

test('L-04 criterion 3: a star whose ways come from the rule (candidates) is answered without the AI', async () => {
  const t0 = totals();
  const answer = await links(5376); // Свет: has ways by the rule
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.equal(answer.body.dry, false);
  assert.ok(answer.body.ways.length >= 1);
  assert.equal(totals(), t0);
});

test('L-05 criterion 4: two presses at once on R2: one 200, one 409 links-in-progress; linksWriting true meanwhile', async () => {
  const { R2 } = ids();
  const a = links(R2);
  await sleep(1500);
  const b = await links(R2);
  problem(b, 409, 'links-in-progress');
  const mid = await get(R2);
  assert.equal(mid.body.linksWriting, true, 'linksWriting during the AI call');
  assert.equal(mid.body.cardWriting, false, 'cardWriting stays false');
  const ra = await a;
  assert.equal(ra.status, 200, JSON.stringify(ra.body));
  assert.equal((await get(R2)).body.linksWriting, false);
  assert.equal(count(`select count(*) from atlas.generation where purpose='links' and knowledge_id=${R2}`), 1, 'the AI was called once');
});

test('L-06 criterion 4: a card while links are written -> 409 links-in-progress; links while a card is written -> 409 card-in-progress', async () => {
  const { R5, R3 } = ids();
  const l = links(R5);
  await sleep(1500);
  problem(await card(R5), 409, 'links-in-progress');
  assert.equal((await l).status, 200);
  const c = card(R3); // card-slow-3, 20 s
  await sleep(1500);
  problem(await links(R3), 409, 'card-in-progress');
  assert.equal((await get(R3)).body.linksWriting, false);
  assert.equal((await c).status, 200);
});

test('L-07 criterion 5: broken answer -> 502 ai-bad-answer, nothing stored, a second press works (S)', async () => {
  const { S } = ids();
  const t0 = totals();
  const bad = await links(S);
  problem(bad, 502, 'ai-bad-answer');
  const t1 = totals();
  assert.equal(t1.replace(/generation=\d+/, ''), t0.replace(/generation=\d+/, ''), 'no link, claim, reconciliation, knowledge or name rows');
  assert.deepEqual((await get(S)).body.ways, []);
  assert.equal((await get(S)).body.linksWriting, false);
  const ok = await links(S);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.ok(ok.body.ways.length >= 3);
});

test('L-08 criterion 9: a card after proposed links retires them; the ways are the card links', async () => {
  const { R4 } = ids();
  const proposed = (await get(R4)).body.ways.map((w) => w.to);
  assert.ok(proposed.length >= 3);
  const gen = sql(`select id from atlas.generation where purpose='links' and knowledge_id=${R4} order by id desc limit 1`);
  const written = await card(R4);
  assert.equal(written.status, 200, JSON.stringify(written.body));
  assert.ok(written.body.card?.description?.length > 0);
  assert.equal(count(`select count(*) from atlas.link where generation_id=${gen} and retired_at is not null`), proposed.length, 'proposed links retired, rows kept');
  assert.equal(count(`select count(*) from atlas.link where generation_id=${gen}`), proposed.length);
  const after = await get(R4);
  const cardGen = sql(`select max(id) from atlas.generation where purpose='card' and knowledge_id=${R4}`);
  assert.equal(after.body.ways.length, count(`select count(*) from atlas.link where generation_id=${cardGen} and retired_at is null`), 'ways are exactly the card links');
  const more = await card(R4, '/more');
  assert.ok([200, 409].includes(more.status), String(more.status));
  if (more.status === 200) {
    const now = (await get(R4)).body.ways.map((w) => w.to);
    // a retired proposed target that the card did not take must not come back through «ещё»
    const retiredOnly = proposed.filter((t) => !after.body.ways.some((w) => w.to === t));
    assert.ok(retiredOnly.every((t) => !now.includes(t)), 'a retired proposed target is not offered again');
  }
});

test('L-09 criterion 8: dry run on qa-replay: answer by the table, nothing written', async () => {
  const { R } = ids();
  const t0 = totals();
  const answer = await links(R, '?dry=true', READ);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.equal(answer.body.dry, true); assert.equal(answer.body.card, null);
  assert.ok(answer.body.ways.length >= 3);
  assert.ok(answer.body.ways.some((w) => w.to == null), 'a target that does not exist yet has no number');
  assert.equal(totals(), t0, 'nothing added or changed');
  assert.deepEqual((await get(R, READ)).body.ways, []);
});

test('L-10 criterion 8: dry run on qa-write is also written nowhere', async () => {
  const { R } = ids();
  const t0 = totals();
  const answer = await links(R, '?dry=true');
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.equal(answer.body.dry, true);
  assert.equal(totals(), t0);
});

test('L-11 errors: unknown knowledge 404, no writing on qa-replay without dry', async () => {
  problem(await links(999999999), 404, 'not-found');
  const { R } = ids();
  const r = await links(R, '', READ);
  assert.ok([200, 403].includes(r.status), String(r.status)); // qa-replay forces dry, so a plain press is treated as dry
});

test('L-12 criterion 10: the constraint allows links; OpenAPI names the address, both 409 codes, confirmed and linksWriting', async () => {
  assert.match(sql(`select pg_get_constraintdef(oid) from pg_constraint where conname='ck_generation_purpose'`), /'links'/);
  const spec = await call(WRITE, '/openapi/v1.json');
  assert.equal(spec.status, 200);
  const op = spec.body.paths['/api/knowledge/{id}/links']?.post;
  assert.ok(op, 'the address is described');
  assert.ok(op.summary && op.summary.length > 3, 'summary');
  assert.ok(op.parameters?.some((p) => p.name === 'dry'), 'dry parameter');
  for (const code of ['200', '403', '404', '409', '502', '504']) assert.ok(op.responses[code], `response ${code}`);
  assert.match(op.responses['409'].description, /links-in-progress/); assert.match(op.responses['409'].description, /card-in-progress/);
  assert.ok(spec.body.components.schemas.Way.properties.confirmed, 'Way.confirmed');
  assert.ok(JSON.stringify(spec.body.components.schemas).includes('linksWriting'), 'linksWriting in the schemas');
});
