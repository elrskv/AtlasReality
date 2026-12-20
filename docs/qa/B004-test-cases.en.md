# B004 proposed links — QA run log

Spec: `docs/specs/backend/B004-proposed-links.ru.md` v1.0.1. Autotest: `docs/qa/b004-api.test.mjs` (HTTP + row counts on `atlas_qa`).

## Run 1 on 347a39f (QA deploy, qa-write 5190 / qa-replay 5191, replay AI, `Deploy-Qa -ResetDatabase`)

Verdict: PASS, no open blocker or major. `b004-api` 12/12.

| Criterion | Result |
|---|---|
| 1 links written | PASS (R4: 3–5 ways, one `links` generation, a link, claim `ai_created` and reconciliation per way; GET after gives the same ways) |
| 2 `confirmed` | PASS (wikipedia and author targets true; the AI's earlier knowledge and a new one false) |
| 3 repeats | PASS (written links, a card and rule ways answered 200, `dry` false, no row added) |
| 4 lock | PASS (two presses: 200 + 409 `links-in-progress`, AI called once; `linksWriting` true meanwhile, `cardWriting` false; card↔links give both 409 codes) |
| 5 broken answer | PASS for 502 `ai-bad-answer` (S: nothing stored, second press 200). Not run: the selection cases (unknown family, six links, merged targets) and 504 — no replay file; backend autotests only |
| 6 origin | PASS (`ai`/`both`, never `article`) |
| 7 probe traces | not run (needs a trace row; backend autotests only) |
| 8 dry run | PASS on qa-replay and qa-write (`dry` true, a new target has `to` null, no row added anywhere) |
| 9 card after links | PASS (proposed links retired, rows kept, ways = card links; «ещё» did not offer a retired target) |
| 10 migration, contract | PASS (constraint allows `links`; `migrate --compare` "No differences"; OpenAPI has the address, summary, `dry`, 200/403/404/409/502/504, both 409 codes, `Way.confirmed`, `linksWriting`). Not run: the before/after content comparison on a restored author-layer copy (release step) |
| 11 observation (real AI) | not run (subscription; only on the author's word) |

Beyond the criteria: ids `abc`, `0`, `-5` → 404 Russian problem; `dry=maybe` and `dry` twice → 400; GET on the address → 405; a foreign Origin → 403.
