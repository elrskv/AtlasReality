---
name: orchestration
description: Which model does which work in Atlas of Knowledge and how the work is handed between them - Fable for architecture and arbitration, Opus for specs, plans and review, Sonnet for implementation and probes, Haiku for search, summaries and translation, GPT (Codex) for blind checks. Use before writing an ADR, a spec, a plan or tasks, before implementing tasks, when spawning any agent, and when GPT's finding and your own judgement disagree.
---

# Orchestration of models

The author's decisions: discussion log §87-91, `docs/process/delegation.ru.md`, constitution 0.6 (articles 18, 20). The table below is the assistant's choice (§41); the author may cancel it.

## Who does what

| Work | Model | How |
|---|---|---|
| Architecture: an ADR, how the service or the sky is built, the "how we build" part of a plan | Fable | Agent `architect` (roles: `docs/process/roles.ru.md`, §119), called before a plan and for any decision across both sides; you give it the question, the constitution, the ADR register and the relevant standard; it writes the draft, you review and commit |
| Arbitration: GPT and you disagree on a technical finding | Fable | Agent with `model: "fable"`, see "Arbiter" below |
| Escalation: you are stuck after two honest attempts; a long autonomous pass over a whole spec | Fable | Agent with `model: "fable"` |
| Spec drafts, plans, task lists, clarify-check, code review | Opus | Yourself when the session runs on Opus; otherwise an agent with `model: "opus"` |
| Implementing tasks by an approved plan, probes, tests | Sonnet | Agents with `model: "sonnet"`, one task each, files of different tasks never overlap; you review the result |
| Searching the code, summaries, translating documents to English, mechanical edits | Haiku | Agents with `model: "haiku"` |
| Blind check of documents and code | GPT | Skill `cross-check`; automatic after a commit |
| Acceptance testing as a user, before the author is told "ready" | Sonnet | Tester session or agent `tester`; skill `testing`; bugs go to `docs/bugs.ru.md` |

- The model of the main session is the author's choice in the app; skills never change it. The table decides the agents you spawn.
- Claude models never check each other blind: they share habits. The blind check is GPT's.
- **When our caps on GPT checks are reached** (the author's rule, §99-§100; the daily cap, the per-document cap or the ChatGPT subscription limit; not the 3-rounds cap): Fable reviews instead; Fable out of its limit - Opus; Opus out too - wait for the reset. The result is marked "not checked by GPT" and GPT re-checks it after the reset. Details - skill `cross-check`.
- **When Fable is out of its limit** (the author's rule, 9 December): Opus does Fable's work, and the result is marked `Fable review pending` in the document (status line or a note in the task list) - once the limit resets, Fable reviews it again and the mark is removed. Do not wait for the reset.
- The Claude subscription is shared with the author's job: Fable only where the table says, Opus where judgement matters, the rest goes down to Sonnet and Haiku.
- Cards in the product are written by Sonnet (§11); this table is about building the product, not about the product.

## Arbiter

When GPT's finding and your judgement disagree and the point changes behaviour or design (not wording):

1. Spawn an agent with `model: "fable"`. Give it: the document (path), GPT's finding verbatim, your counter-argument verbatim, the constitution and the relevant ADR or standard. Do not tell it which side you prefer beyond your argument. Ask for: the winner (`gpt`, `claude`, `neither`), the reasoning in three to five sentences, and the fix if any.
2. Apply the decision. Record it:
   `python -I .claude/skills/cross-check/cross_check.py arbiter <answer file> --finding "<location>" --winner gpt|claude|neither --note "<one line>"`
3. Fable is a Claude model and may lean towards Claude's view: the record keeps GPT's argument, and the author may cancel.
4. A rule-level question (what the product does, a principle, scope of a spec) is not arbitrated: it goes to the author as one line - what the dispute is and what each side proposes.

## Two sessions

Backend and frontend run in separate sessions (CLAUDE.md, "Две сессии"). A question for the other side goes through the API contract of spec B001: the backend session changes the spec, the frontend session reads it. A message to the other session (SendMessage) is delivered only when both sessions run in the same permission mode; if it is held, tell the author in one line what to pass on. Never route around a held message.
