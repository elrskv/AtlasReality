---
name: cross-check
description: Blind cross-check of a project document or change by GPT (Codex CLI, read-only, the author's ChatGPT Plus subscription). Use after writing or substantially editing a spec, plan, task list, ADR or standard, in clarify-check, before accepting a code change, before running a migration or SQL that touches schema atlas, and after translating a document to English. Not for writing code or documents.
---

# Cross-check by GPT

The author decided (discussion log §88, §89; `docs/process/delegation.ru.md`; constitution 0.6, articles 18 and 20): standards, technical ADRs, plans and tasks are accepted by the assistant after a blind check by a model from another vendor; only substantive disagreements go to the author. GPT only reads. It never writes to the repository and never writes code or documents.

## Run

```
python -I .claude/skills/cross-check/cross_check.py --kind <kind> --effort <low|medium|high> \
    --doc <file under review> [--doc ...] [--context <reference file> ...] [--diff <range>] --note "<why>"
```

- `--kind`: `spec`, `clarify`, `plan`, `tasks`, `adr`, `standard`, `diff`, `sql`, `translation`.
- `--effort`: `high` for plans, ADRs, specs and SQL on schema `atlas`; `medium` for tasks, diffs, standards; `low` for translations. ChatGPT Plus limits are small: one call per document version, documents of one step together in one call.
- `--context`: the spec for a plan or tasks; the constitution for specs, ADRs and standards; the Russian original for a translation. Keep it to what the check needs: every inlined file costs limit.
- Never put your own reasoning, doubts or the author's chat into the prompt: the check is blind. Documents in the repository are fair game.
- Run it in the background: a `high` call takes minutes.

Output: JSON with `summary` and `findings` (`location`, `severity` blocker/major/minor, `issue`, `suggestion`) in Russian. The answer and a line in `data/cross_check/log.jsonl` (tokens, seconds, counts) are kept outside git.

## After the answer

1. Judge every finding yourself against the text. Do not accept a finding because GPT said it, do not reject it because it is inconvenient.
2. Fix what is right. For a finding you reject, write one line why.
3. Record the verdict in the log line (`verdict`: how many findings were right, wrong, already known) — this is the data of probe 023 (does the check pay for its limit).
4. A substantive disagreement that stays (a rule-level question, or you and GPT disagree on something that changes behaviour): technical ones go to Fable as arbiter; rule-level ones go to the author as one line — what the dispute is and what each side proposes. Never send the author the whole list.
5. Mention in the commit message that the document passed a cross-check.
