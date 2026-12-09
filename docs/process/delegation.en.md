# Delegation: how the author stops being the bottleneck

- **Status:** accepted by the author (§88): levels of freedom and the rule "unread counts as in force until the author cancels it". The second model is GPT via Codex CLI on a ChatGPT subscription ($20); Gemini is not used
- **Date:** 9 December 2026

Russian original: [`delegation.ru.md`](delegation.ru.md).

## What is waiting for the author now

Constitution 0.5, three standards, ADR 0006, the "web or engine" analysis, concept 0.4, spec F001, and the plan and tasks for B001. All of this stands "as a hypothesis": work goes on, but it rests on the assistant's word.

## Proposal

**1. Three levels of AI freedom.**

| Level | What | Who decides |
|---|---|---|
| Alone | Code, tests, refactoring, layout, libraries within ADRs, data rules ("decide it yourself", §41) | AI; recorded in the document |
| Alone, with cross-check | Standards, technical ADRs, plans and tasks, clarify-check | AI; a second model checks blind; the author gets only the disagreements |
| Author | Product goals, the constitution, what goes into a spec, acceptance, data, security, the author's PC | Author |

**2. A second model reads in place of the author.** A level-2 document is checked by a model from another provider (GPT via Codex CLI, Gemini via Gemini CLI — on subscriptions, so article 24 is not violated). It does not see the assistant's reasoning. If they agree, the document is accepted. If they disagree on substance, the author gets one line: what the dispute is about and what each side proposes.

**3. Acceptance by result, not by text.** As with B001 (§74): the author looks at `.http`, the live sky, a measurement. For the author, a spec is one page: the goal and the acceptance signs; the rest is at level 2.

**4. Unread counts as in force until the author cancels it.** Instead of "awaiting approval": "accepted by the assistant, the author may cancel". Old documents are moved to this status with one edit.

## Model orchestration, step by step

1. **Probe 023 — second model.** Install Codex CLI (and, if there is a subscription, Gemini CLI); call them from the session (the `ask` skill from OMC, or a direct call). Give the B001 plan and the constitution to the model blind. Measure: whether it found real errors, how many were false, the time taken, and the share of the limit used.
2. **Cross-check inside the process.** If the probe succeeds, it becomes a step in `/spec-plan`, `/spec-tasks`, and in the `spec-reviewer` agent.
3. **Routing by task** (which model for SQL, shaders, review) — once enough of our own statistics has accumulated.
4. **Own orchestrator platform** — a separate product, only by the author's word and not before the first working model of Atlas.

## Claude models among themselves (§88)

Claude has several models; they too can be distributed by task. The assistant's choice, which the author may cancel:

| Work | Model | Why |
|---|---|---|
| Architecture: ADRs, the structure of the service and the sky, the "how we build" section of a plan; escalation: Opus is stuck, a dispute between Claude and GPT over technique, a long independent pass over a whole spec | Fable | The strongest Claude model; at API prices twice Opus, and on the subscription limit also more expensive. Only for escalation, not by default |
| Specs, plans, architecture, review, analysis of complex errors | Opus | Decision quality matters more than the limit |
| Implementation of tasks from a ready plan, probes | Sonnet | Writes code well; cheaper on the limit |
| Code search, summaries, document translation, mechanical edits | Haiku | Fast and cheap |

How: agents receive the model as a parameter (`model`); OMC agents already have their model set by role. A check by a model from the same provider is not blind: Claude models share habits, so the level-2 cross-check is done by GPT, not by another Claude. The Claude subscription is shared with the author's work: Opus only where it is needed, Fable only on escalation. Fable as arbiter in a dispute between Claude and GPT decides only technical disagreements; disagreements at the level of a rule still go to the author. An arbiter from the Claude family may lean toward Claude's answer, so Fable's decision is recorded together with GPT's arguments; the author may cancel it. The model for cards in the product does not change: Sonnet (§11).

## What GPT does (§89)

The ChatGPT Plus subscription ($20) has small limits, so GPT reads and checks, and does not write code. The call is `codex exec --sandbox read-only`: GPT never writes to the repository. Codex CLI 0.174.0, default model `gpt-6.2-sol`, signed in with the author's subscription (verified 9 December).

| Task | Why it fits |
|---|---|
| Blind check of level-2 documents: spec, plan, tasks, ADR, standard | Input is short, the answer is a list of remarks; this is GPT's main work |
| Second opinion in clarify-check: what in the spec is unclear | Another model sees other gaps |
| Review of changes before acceptance (from `git diff`), alongside `spec-reviewer` | Short input; valuable at contested places |
| Check of migrations and SQL that touch the author's layer | Data must not be lost (article 13): a second look is cheap compared with a loss |
| Comparison of English versions of documents with Russian ones | Cheap (low effort); the translation itself is written by Haiku |
| Review of the code of each commit in `src/` (from §91) | The Plus limit is barely spent (the author's word, §91); a second look at every step |

**Automatically (§90).** Project hooks run a check after the session's commit and hand the findings to the same session before the end of its turn; the author writes no prompts. Specs, plans, tasks, ADRs, standards and migrations are checked; code in `src/` is checked by the changes in the commit; English versions are checked against the Russian ones (from §91). Limits (§91): a document is checked up to three times a day (the circle of edits is rechecked, no looping), no more than 25 checks a day in total; no more than three rounds of findings per message of the author (a code fix is also a commit and is also checked; without this cap a session can loop); the next message of the author resets the count. Details are in the `cross-check` skill.

**When our caps on GPT checks are reached (§99, §100).** This means the caps we set ourselves (25 checks a day, a document up to three times in 24 hours), and the same when the ChatGPT subscription limit is spent (Codex reports the usage limit). The cap of three rounds per message of the author is not included: it stops a fix loop, and Fable does not continue it. Fable does the review; when Fable is out of its limit, Opus; when Opus is out too, the work waits for the check (it is not accepted and does not move to the next step). A check by a Claude model is not blind, so the document or the debt register gets the mark "not checked by GPT"; once the limit resets, GPT checks again and the mark is removed.

**Not given to GPT:** writing code and documents, long independent passes, and search across the whole repository. These eat the Plus limit and give two writing agents the same files. Every call is recorded (what was checked, how many tokens, what was found). From these records, probe 023 counts whether the check pays off.

## How it is built into the work (§92)

- Skill `orchestration`: which model does what, how to call Fable as arbiter, how the two sessions talk. The skills `/adr-new`, `/spec-new`, `/spec-clarify`, `/spec-plan`, `/spec-tasks` refer to it and name the model for their step: an ADR and the "how we build" part of a plan — an agent on Fable; spec, plan, tasks — Opus; implementing tasks — agents on Sonnet, one per task; a stuck task — Fable; clarify-check — Opus and GPT in parallel.
- The arbiter's ruling is recorded with `cross_check.py arbiter` in `data/cross_check/arbiter.jsonl`.
- The model of the main session is chosen by the author in the app; skills set the models of the agents the session spawns.

## What changed in the constitution

Articles 18 and 20, version 0.6 (§88).
