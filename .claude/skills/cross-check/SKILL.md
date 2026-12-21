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

Output: JSON with `summary` and `findings` (`location`, `severity` blocker/major/minor, `issue`, `suggestion`) in English (§149; Codex lost Cyrillic in its saved answers on 13 December). The answer and a line in `data/cross_check/log.jsonl` (tokens, seconds, counts) are kept outside git.

## After the answer

1. Judge every finding yourself against the text. Do not accept a finding because GPT said it, do not reject it because it is inconvenient.
2. Fix what is right. For a finding you reject, write one line why.
3. Record the verdict in the log line (`verdict`: how many findings were right, wrong, already known) — this is the data of probe 023 (does the check pay for its limit).
4. A substantive disagreement that stays (a rule-level question, or you and GPT disagree on something that changes behaviour): technical ones go to Fable as arbiter; rule-level ones go to the author as one line — what the dispute is and what each side proposes. Never send the author the whole list.
5. Mention in the commit message that the document passed a cross-check.

## Automatic mode (§90)

Project hooks (`.claude/hooks/cross_check_auto.py`, registered in `.claude/settings.json`) do this without anyone asking:

- After a `git commit` made by this session, checks start in the background, addressed to this session: a spec, plan, tasks, ADR, standard (`.ru.md`) or migration in the commit is checked as a document; code under `src/` (not generated files) as the commit diff (`diff`, medium); an `.en.md` against its `.ru.md` (`translation`, low).
- Before the session ends its turn, the Stop hook waits for its pending checks (up to 9 minutes) and hands it the findings. Then follow "After the answer" above; record the verdict with `cross_check.py verdict <answer file> --right N --wrong N --known N --note "..."`.
- Findings go only to the session that made the commit, never to another session.
- Limits (relaxed by the author, §91): a document at most 3 times in 24 hours, so a round of fixes is re-checked but a loop is not; at most 40 automatic runs (§179) a day; at most 3 rounds of findings per message of the author (a fix commit of code triggers a new diff check, so without this cap a session could loop) - the next message of the author resets the count. `[no-cross-check]` in the commit message skips it (use only for typo-level commits).
- **Our caps reached (the author's rule, §99-§100):** when the hook skips a check because of our own caps - the daily cap of 40 or a document already checked 3 times in 24 hours - or Codex reports that the ChatGPT subscription limit is spent (not the 3-rounds cap, which stops a loop and is not continued by Fable), review the same material with an agent `model: "fable"` (same blind prompt: the document or diff, the constitution, the relevant standard or ADR; not your reasoning). Fable out of its limit - `model: "opus"`. Opus out too - `model: "sonnet"`. Never wait (§189): a review is not a blocker. If a review agent hangs or returns nothing within about 30 minutes, run it again or give it to the next model; meanwhile commit the work and go on to the next task, fixing the findings when they come. Only "ready for acceptance" waits until some review has passed. Mark the document or the tech-debt register "not checked by GPT"; GPT re-checks after the reset and the mark is removed.
- Manual runs (the command above) are still right for documents of another session or for a second opinion; findings for another session's documents go to the author, who passes them on.
