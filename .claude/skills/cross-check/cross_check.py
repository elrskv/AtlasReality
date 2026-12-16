"""Blind cross-check of project documents by GPT through Codex CLI (read-only).

Usage:
  python -I .claude/skills/cross-check/cross_check.py --kind plan --effort high \
      --doc docs/specs/backend/B001-.../plan.ru.md --context docs/constitution.ru.md

The documents under check and the context documents are inlined into the prompt;
GPT may also read other files of the repository (sandbox read-only), never write.
The structured answer and one log line (tokens, counts) go to data/cross_check/.
"""
import argparse, datetime, json, os, pathlib, shutil, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = ROOT / "data" / "cross_check"
SCHEMA = pathlib.Path(__file__).with_name("schema.json")

KINDS = {
    "spec": "a product specification. Look for ambiguity, missing cases, untestable acceptance criteria, contradictions with the context documents",
    "clarify": "a draft specification. List only what is ambiguous or missing - questions a developer would have to guess about",
    "plan": "an implementation plan for an approved specification. Look for gaps against the spec, wrong order, risky steps, design flaws, contradictions with the constitution, ADRs and standards",
    "tasks": "a task list for an approved plan. Look for tasks missing against the plan and spec, wrong dependencies, tasks that cannot be verified",
    "adr": "an architecture decision record. Look for weak reasoning, missing alternatives, hidden costs, contradictions with the constitution",
    "standard": "a coding or database standard. Look for contradictions, rules that cannot be checked, rules that conflict with the constitution or ADRs",
    "diff": "a code change (git diff). Look for bugs, data-loss risks, deviations from the spec and standards",
    "sql": "a database migration or SQL. Look above all for any risk of losing or corrupting data in the author's layer (schema atlas), then for correctness and locking",
    "translation": "an English translation (first document) of a Russian original (context). Look only for meaning that differs or is missing",
}

PROMPT = """You are an independent reviewer for the project Atlas of Knowledge. You see the work cold: nobody explains the author's reasoning to you, judge the text as it stands.

Under review: {what}.

Rules:
- Report only substantive problems a careful senior engineer would raise. No style nitpicks, no praise.
- Every finding names the exact place (file and section or line) and is checkable.
- If you are not sure, say so in the finding instead of inventing certainty.
- The constitution (if given) outranks ADRs, standards and specs; a contradiction with it is a blocker.
- You may read other files of the repository to check references; you must not modify anything.
- Write summary, issue and suggestion in English (plain ASCII where possible); quote Russian text of the documents only where needed; keep identifiers as they are.
- An empty findings list is a valid answer.

{docs}"""


def block(tag, path):
    text = (ROOT / path).read_text(encoding="utf-8")
    return f'<{tag} path="{path}">\n{text}\n</{tag}>'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kind", required=True, choices=KINDS)
    ap.add_argument("--doc", action="append", default=[], help="document under review (repeatable)")
    ap.add_argument("--context", action="append", default=[], help="reference document (repeatable)")
    ap.add_argument("--diff", help="git revision range; adds `git diff <range>` as a document")
    ap.add_argument("--effort", default="medium", choices=["low", "medium", "high", "xhigh"])
    ap.add_argument("--model", help="Codex model; default is the CLI default")
    ap.add_argument("--note", default="", help="free text for the log")
    ap.add_argument("--owner", help="session id to deliver the answer to ('*' = the session that worked on the documents)")
    ap.add_argument("--exclude", action="append", default=[], help="session id that must not receive it")
    ap.add_argument("--pending", help="pending marker to remove when done")
    a = ap.parse_args()
    if not a.doc and not a.diff:
        ap.error("give --doc or --diff")
    try:
        run_check(a)
    finally:
        if a.pending:
            pathlib.Path(a.pending).unlink(missing_ok=True)


def deliver(a, answer, result, log):
    """Put the answer into the inbox; the Stop hook hands it to the owning session."""
    box = OUT / "inbox"
    box.mkdir(parents=True, exist_ok=True)
    item = {"owner": a.owner, "exclude": a.exclude, "kind": a.kind, "docs": a.doc + ([f"git diff {a.diff}"] if a.diff else []),
            "answer": answer.name, "result": result, "error": None if result else f"no structured answer (exit {log['exit']})"}
    (box / f"{answer.stem}.json").write_text(json.dumps(item, ensure_ascii=False, indent=1), encoding="utf-8")


def run_check(a):

    parts = [block("document", p) for p in a.doc] + [block("context", p) for p in a.context]
    if a.diff:
        d = subprocess.run(["git", "diff", a.diff], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", check=True).stdout
        parts.insert(0, f'<document path="git diff {a.diff}">\n{d}\n</document>')
    prompt = PROMPT.format(what=KINDS[a.kind], docs="\n\n".join(parts))

    OUT.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    answer = OUT / f"{stamp}-{a.kind}.json"
    codex = shutil.which("codex") or shutil.which("codex.cmd")
    npm = pathlib.Path(os.environ.get("APPDATA", "")) / "npm" / "codex.cmd"
    if not codex and npm.exists():
        codex = str(npm)
    if not codex:
        sys.exit("codex CLI not found")
    cmd = [codex, "exec", "--sandbox", "read-only", "--ephemeral", "--skip-git-repo-check",
           "-C", str(ROOT), "--json", "--output-schema", str(SCHEMA), "-o", str(answer),
           "-c", f"model_reasoning_effort={a.effort}",
           "-c", "approval_policy=\"never\""]  # sandbox stays read-only; never pause for an approval nobody can give
    if a.model:
        cmd += ["-m", a.model]
    cmd.append("-")
    t0 = datetime.datetime.now()
    # One Codex run at a time: parallel runs (the commit hook starts one per document) clash over Codex's cache files.
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / "codex.lock").open("a+b") as lock:
        import msvcrt, time
        lock.seek(0)
        while True:
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError:
                time.sleep(2)
        t0 = datetime.datetime.now()
        try:
            run = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding="utf-8", errors="replace")
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
    secs = round((datetime.datetime.now() - t0).total_seconds(), 1)

    usage, model = {}, None
    for line in run.stdout.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        u = ev.get("usage") or (ev.get("item") or {}).get("usage")
        if isinstance(u, dict):
            usage = u
        model = model or ev.get("model")

    result = None
    if answer.exists():
        try:
            result = json.loads(answer.read_text(encoding="utf-8"))
        except ValueError:
            pass
    counts = {}
    for f in (result or {}).get("findings", []):
        counts[f["severity"]] = counts.get(f["severity"], 0) + 1

    log = {"at": t0.isoformat(timespec="seconds"), "kind": a.kind, "docs": a.doc, "context": a.context,
           "diff": a.diff, "effort": a.effort, "model": a.model or model, "seconds": secs,
           "exit": run.returncode, "usage": usage, "findings": counts, "answer": answer.name,
           "note": a.note, "verdict": None}
    with (OUT / "log.jsonl").open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(log, ensure_ascii=False) + "\n")

    if a.owner:
        deliver(a, answer, result, log)
    if result is None:
        sys.stderr.write(run.stderr[-3000:])
        sys.exit(f"no structured answer (exit {run.returncode})")
    print(json.dumps({"log": log, "result": result}, ensure_ascii=False, indent=1))


def verdict():
    """verdict <answer file> --right N --wrong N [--known N] [--note text]: record the judgement of a run."""
    ap = argparse.ArgumentParser(prog="cross_check.py verdict")
    ap.add_argument("answer")
    ap.add_argument("--right", type=int, required=True)
    ap.add_argument("--wrong", type=int, required=True)
    ap.add_argument("--known", type=int, default=0)
    ap.add_argument("--note", default="")
    a = ap.parse_args(sys.argv[2:])
    name = pathlib.Path(a.answer).name
    path = OUT / "log.jsonl"
    lines = [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]
    hit = [x for x in lines if x.get("answer") == name]
    if not hit:
        sys.exit(f"no log line for {name}")
    hit[-1]["verdict"] = {"right": a.right, "wrong": a.wrong, "known": a.known, "note": a.note}
    path.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines), encoding="utf-8")
    print(f"verdict recorded for {name}")


def arbiter():
    """arbiter <answer file> --finding <location> --winner gpt|claude|neither [--note text]: record Fable's ruling."""
    ap = argparse.ArgumentParser(prog="cross_check.py arbiter")
    ap.add_argument("answer")
    ap.add_argument("--finding", required=True)
    ap.add_argument("--winner", required=True, choices=["gpt", "claude", "neither"])
    ap.add_argument("--note", default="")
    a = ap.parse_args(sys.argv[2:])
    OUT.mkdir(parents=True, exist_ok=True)
    line = {"at": datetime.datetime.now().isoformat(timespec="seconds"), "answer": pathlib.Path(a.answer).name,
            "finding": a.finding, "winner": a.winner, "note": a.note}
    with (OUT / "arbiter.jsonl").open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(line, ensure_ascii=False) + "\n")
    print(f"ruling recorded: {a.winner}")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "verdict":
        verdict()
    elif len(sys.argv) > 1 and sys.argv[1] == "arbiter":
        arbiter()
    else:
        main()
