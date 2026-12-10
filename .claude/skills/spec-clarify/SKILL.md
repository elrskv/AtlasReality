---
name: spec-clarify
description: Clarify-check of a spec draft - find what is ambiguous or missing before the author approves it. Use right after /spec-new, after any substantial edit of a draft, and before sending a spec to the author for approval.
argument-hint: "[spec number]"
---

Run the clarify-check on a spec draft: $ARGUMENTS

The author introduced this step (discussion 2, section 67). Its purpose: nothing ambiguous reaches approval, and nothing is decided silently during implementation. It must not turn into a stream of questions to the author (section 39).

1. Read the spec in `docs/specs/backend/` or `docs/specs/frontend/`, the constitution `docs/constitution.ru.md`, the ADR registry, the standards it refers to and `docs/analysis/glossary.ru.md`. The spec must be a draft; an approved spec is not edited here - a change of behaviour is a new version.
2. Go through the checklist and write down every place where two reasonable readers would build different things:
   - **Scope** - what is in, what is deliberately out; anything that is in neither list.
   - **Behaviour** - each step the author takes and what they see; first run, empty state, repeat of the same action, going back.
   - **Use cases and behaviour changes (§146)** - the spec has the sections "Сценарии использования" (UC-N with actor, start, main flow, other flows, result), "Изменение синхронного поведения" (was -> now) and "Изменение асинхронного поведения" (background, queues, events, polling; "нет" if none). A missing section is a finding to fix, not a question for the author.
   - **Data** - which tables are read and written; what happens to rows that already exist in the author's layer; what is written when the AI answer arrives late or never.
   - **Errors and edges** - the AI is unavailable or answers garbage, a name is not found or is ambiguous, the phone disconnects, two requests at once.
   - **Acceptance criteria** - each is one action and one expected result the author can check by hand; each behaviour has a criterion; no criterion tests something outside the scope.
   - **Words** - every term is in the glossary and is used in one sense.
   - **Constitution, ADRs, standards** - the section "Сверка с конституцией" is filled in; nothing contradicts an article, an accepted ADR or a standard.
   - **One side** - the spec describes either the service or the sky, not both; what the sky needs from the service is in a backend spec's API contract (discussion 2, section 78).
   - **Size** - a spec that needs more than about ten acceptance criteria is probably two specs.
3. Sort what you found:
   - **Technical level** (a default, a limit, a name, an order of steps, an error text): decide yourself, write the decision into the spec and mark it "выбор ассистента" in the section "Уточнения". The author can cancel it.
   - **Rule level** (what the product does, what the author sees, what happens to their data, anything that touches an article of the constitution): a question for the author.
   - Never ask the author to judge an individual case; ask about the rule and give two or three examples.
4. Questions for the author: one batch, at most five, the most consequential first. Each has two to four options, your recommendation first, and one line on what each option costs. If there are more than five, the spec is too big or too early - say so instead of asking more.
5. Write the result into the spec's section "Уточнения": what was unclear and how it was resolved, or which questions are waiting. Move anything unresolved to "Открытые вопросы".
6. Commit: "Clarify spec XNNN". Push.
7. Tell the author: how many ambiguities were found, how many you resolved yourself (one line each), and the questions that need them. If nothing needs the author, say that the spec is ready for `/spec-approve`.

When the author answers: record their words in the discussion log, update the spec, check whether the answer is a principle (the `constitution` skill), and run the checklist once more on the changed parts.

## Models (skill `orchestration`)

Run the clarify-check yourself (Opus) and, in parallel, a blind GPT one: `cross_check.py --kind clarify --effort high --doc <spec> --context docs/constitution.ru.md`. Merge both lists; only rule-level questions go to the author.
