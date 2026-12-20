"""Automatic blind cross-check by GPT (discussion log §88-90, docs/process/delegation.ru.md).

Two entry points, both called by Claude Code hooks with the hook JSON on stdin:

  commit  (PostToolUse, Bash) - after a successful `git commit`, finds level-2 documents in
          HEAD (specs, plans, tasks, ADRs, standards, migrations) and starts cross_check.py in
          the background for them, addressed to the session that committed.
  stop    (Stop) - before a session ends its turn: waits for its pending checks, then hands it
          the findings that are addressed to it (decision "block" with the findings as reason),
          so the session verifies and fixes them without the author writing a prompt.

What is checked: specs, plans, tasks, ADRs, standards, migrations (as documents); code under src/
(as the commit diff); English versions of documents (against the Russian original).
Limits protect the ChatGPT Plus subscription: a document is checked automatically at most
PER_DOC_PER_DAY times in 24 hours (a round of fixes gets re-checked, an endless loop does not),
and no more than DAILY_CAP automatic runs a day. Commit message containing
"[no-cross-check]" skips the check.
"""
import datetime
import json
import os
import pathlib
import re
import subprocess
import sys
import time

ROOT = pathlib.Path(os.environ.get("CLAUDE_PROJECT_DIR") or pathlib.Path(__file__).resolve().parents[2])
OUT = ROOT / "data" / "cross_check"
INBOX = OUT / "inbox"
PENDING = OUT / "pending"
SCRIPT = ROOT / ".claude" / "skills" / "cross-check" / "cross_check.py"
PER_DOC_PER_DAY = 3
DAILY_CAP = 40
WAIT_SECONDS = 540
MAX_ROUNDS = 3  # rounds of findings handed to a session per message of the author: no endless fix-review loop
ROUNDS = OUT / "rounds"
CONSTITUTION = "docs/constitution.ru.md"
DB_STANDARD = "docs/db-design/standards.ru.md"

SPEC = re.compile(r"^docs/specs/(backend|frontend)/([BF]\d{3}-[^/]+)\.ru\.md$")
PLAN = re.compile(r"^docs/specs/(backend|frontend)/([BF]\d{3}-[^/]+)/(plan|tasks)\.ru\.md$")
ADR = re.compile(r"^docs/adr/\d{4}-[^/]+\.ru\.md$")
STANDARD = re.compile(r"^docs/(code-design|db-design)/[^/]+\.ru\.md$")
COMMIT = re.compile(r"(?m)(^|[;&|(]\s*)git\s+(-C\s+\S+\s+)?commit(?![\w-])")
TRANSLATION = re.compile(r"^docs/.+\.en\.md$")
CODE = re.compile(r"^src/.+\.(cs|ts|tsx|css|json|csproj|props|targets|http)$")
GENERATED = re.compile(r"(Designer|ModelSnapshot)\.cs$|/openapi/|package-lock\.json$")
MIGRATION = re.compile(r"^src/.+/Migrations/(?!.*(Designer|ModelSnapshot)\.cs$)[^/]+\.cs$")


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8").stdout


def classify(files, sha=None):
    """Group changed files into checks: kind -> (docs, context, effort[, diff])."""
    groups = {}
    code = [f for f in files if CODE.match(f) and not GENERATED.search(f) and not MIGRATION.match(f)]
    if code and sha:
        side = "frontend" if all(f.startswith("src/sky/") for f in code) else "backend"
        groups["diff"] = {"docs": [], "context": {CONSTITUTION}, "effort": "medium", "diff": f"{sha}~1..{sha}", "side": side}

    def add(kind, doc, context, effort):
        g = groups.setdefault(kind, {"docs": [], "context": set(), "effort": effort})
        g["docs"].append(doc)
        g["context"].update(c for c in context if (ROOT / c).exists() and c not in files)

    for f in files:
        if m := SPEC.match(f):
            add("spec", f, [CONSTITUTION], "high")
        elif m := PLAN.match(f):
            spec = f"docs/specs/{m[1]}/{m[2]}.ru.md"
            if m[3] == "plan":
                add("plan", f, [spec, CONSTITUTION], "high")
            else:
                add("tasks", f, [spec, f"docs/specs/{m[1]}/{m[2]}/plan.ru.md"], "medium")
        elif ADR.match(f):
            add("adr", f, [CONSTITUTION], "high")
        elif STANDARD.match(f):
            add("standard", f, [CONSTITUTION], "medium")
        elif MIGRATION.match(f):
            add("sql", f, [DB_STANDARD], "high")
        elif TRANSLATION.match(f) and (ROOT / f.replace(".en.md", ".ru.md")).exists():
            add("translation", f, [f.replace(".en.md", ".ru.md")], "low")
    # a plan and its tasks changed together: one call
    if "plan" in groups and "tasks" in groups:
        t = groups.pop("tasks")
        groups["plan"]["docs"] += t["docs"]
        groups["plan"]["context"] = {c for c in groups["plan"]["context"] | t["context"] if c not in groups["plan"]["docs"]}
    return groups


def recent_runs():
    log = OUT / "log.jsonl"
    if not log.exists():
        return []
    out = []
    for line in log.read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(line))
        except ValueError:
            pass
    return out


def before_file(data):
    return OUT / "head" / f"{data.get('session_id') or 'none'}.txt"


def on_pre(data):
    """PreToolUse: remember HEAD before a commit command, to tell our commit from another session's."""
    if not COMMIT.search((data.get("tool_input") or {}).get("command", "")):
        return
    f = before_file(data)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(git("rev-parse", "HEAD").strip(), encoding="utf-8")


def on_commit(data):
    cmd = (data.get("tool_input") or {}).get("command", "")
    if not COMMIT.search(cmd):
        return
    resp = data.get("tool_response") or {}
    if isinstance(resp, dict) and (resp.get("interrupted") or resp.get("returnCodeInterpretation") == "error"):
        return
    head = git("log", "-1", "--format=%H%n%ct%n%s%n%b")
    if not head or "[no-cross-check]" in head:
        return
    sha, ct = head.splitlines()[:2]
    before = before_file(data)
    was = before.read_text(encoding="utf-8").strip() if before.exists() else ""
    before.unlink(missing_ok=True)
    # this command made the commit: HEAD moved during it, and the commit is fresh
    if sha == was or time.time() - int(ct) > 120:
        return
    files = [f for f in git("diff-tree", "--no-commit-id", "--name-only", "-r", sha).splitlines() if f]
    groups = classify(files, sha)
    if not groups:
        return
    session = data.get("session_id") or "*"
    done_rounds = rounds(session)
    if done_rounds >= MAX_ROUNDS:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext":
            f"Cross-check paused: {done_rounds} rounds of findings since the author's last message. "
            "Finish the work and report; the next message of the author resumes the checks."}}))
        return

    now = datetime.datetime.now()
    runs = recent_runs()
    auto_today = sum(1 for r in runs if r.get("note", "").startswith("auto") and r.get("at", "")[:10] == now.date().isoformat())
    since = (now - datetime.timedelta(hours=24)).isoformat(timespec="seconds")
    checks = {}
    for r in runs:
        if r.get("at", "") >= since:
            for d in r.get("docs", []):
                checks[d] = checks.get(d, 0) + 1

    PENDING.mkdir(parents=True, exist_ok=True)
    started, skipped = [], []
    for kind, g in groups.items():
        docs = [d for d in g["docs"] if checks.get(d, 0) < PER_DOC_PER_DAY]
        if not docs and not g.get("diff"):
            skipped.append(f"{kind}: already checked {PER_DOC_PER_DAY} times in 24 h")
            continue
        if auto_today >= DAILY_CAP:
            skipped.append(f"{kind}: daily cap {DAILY_CAP} reached")
            continue
        auto_today += 1
        marker = PENDING / f"{session}-{now:%Y%m%d%H%M%S}-{kind}.json"
        marker.write_text(json.dumps({"owner": session, "kind": kind, "docs": docs, "at": now.isoformat(timespec="seconds")}), encoding="utf-8")
        args = [sys.executable, "-I", str(SCRIPT), "--kind", kind, "--effort", g["effort"], "--owner", session,
                "--pending", str(marker), "--note", f"auto: commit {sha[:7]}"]
        for d in docs:
            args += ["--doc", d]
        if g.get("diff"):
            args += ["--diff", g["diff"]]
        for c in sorted(g["context"]):
            args += ["--context", c]
        flags = 0
        if os.name == "nt":
            flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
        with open(OUT / "auto.log", "a", encoding="utf-8") as logf:
            subprocess.Popen(args, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=logf, stderr=logf, creationflags=flags, close_fds=True)
        started.append(f"{kind}: {', '.join(docs) or g.get('diff')}")

    msg = []
    if started:
        msg.append("GPT cross-check started in the background for " + "; ".join(started) + ". The findings will be handed to this session before it ends its turn.")
    if skipped:
        msg.append("Cross-check skipped: " + "; ".join(skipped) + ".")
        if any("daily cap" in x or "times in 24 h" in x for x in skipped):
            msg.append("Our caps on GPT checks are reached (author's rule, sections 99-100): review this commit with an agent model fable instead; if Fable is out of its limit, model opus; if Opus is out too, wait and do not accept the work. Mark it 'not checked by GPT' for a re-check after the reset (skill cross-check).")
    if msg:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": " ".join(msg)}}))


def rounds(session):
    f = ROUNDS / f"{session}.txt"
    try:
        return int(f.read_text(encoding="utf-8").strip() or 0)
    except (OSError, ValueError):
        return 0


def on_prompt(data):
    """UserPromptSubmit: a message of the author starts a fresh count of rounds."""
    (ROUNDS / f"{data.get('session_id') or 'none'}.txt").unlink(missing_ok=True)


def mine(item, session, transcript):
    if session in item.get("exclude", []):
        return False
    # only the session that made the commit: findings never go to another session
    return item.get("owner") == session


def on_stop(data):
    session = data.get("session_id") or ""
    transcript = data.get("transcript_path") or ""
    deadline = time.time() + WAIT_SECONDS
    while PENDING.exists() and any(p.name.startswith(session + "-") for p in PENDING.glob("*.json")):
        if time.time() > deadline:
            break
        time.sleep(10)
    if not INBOX.exists():
        return
    found = []
    for p in sorted(INBOX.glob("*.json")):
        try:
            item = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if mine(item, session, transcript):
            found.append((p, item))
    if not found:
        return
    ROUNDS.mkdir(parents=True, exist_ok=True)
    (ROUNDS / f"{session}.txt").write_text(str(rounds(session) + 1), encoding="utf-8")
    done = INBOX / "delivered"
    done.mkdir(exist_ok=True)
    parts = []
    for p, item in found:
        head = f"GPT cross-check ({item['kind']}) of {', '.join(item['docs'])} - answer data/cross_check/{item['answer']}"
        if item.get("error"):
            parts.append(f"{head}: failed ({item['error']}); see data/cross_check/auto.log.")
        else:
            r = item["result"]
            lines = [f"- [{f['severity']}] {f['location']}: {f['issue']} -> {f['suggestion']}" for f in r.get("findings", [])]
            parts.append(f"{head}. {r.get('summary', '')}\n" + ("\n".join(lines) or "- no findings"))
        item["delivered_to"] = session
        (done / p.name).write_text(json.dumps(item, ensure_ascii=False, indent=1), encoding="utf-8")
        p.unlink()
    reason = ("Blind GPT cross-check findings for documents of this session (skill cross-check). "
              "Verify every finding against the text yourself; fix what is right in the documents this session owns; "
              "for a finding you reject, note one line why. Record the verdict: "
              "python -I .claude/skills/cross-check/cross_check.py verdict <answer file> --right N --wrong N --known N --note \"...\". "
              "A technical disagreement that stays goes to Fable as arbiter; only a rule-level question goes to the author, one line. "
              "Commit the fixes (a document is checked at most 3 times in 24 hours). Then report to the author in two or three lines.\n\n"
              + "\n\n".join(parts))
    print(json.dumps({"decision": "block", "reason": reason}))


def main():
    try:
        data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    except Exception:
        return 0
    try:
        if sys.argv[1:] == ["pre"]:
            on_pre(data)
        elif sys.argv[1:] == ["commit"]:
            on_commit(data)
        elif sys.argv[1:] == ["prompt"]:
            on_prompt(data)
        elif sys.argv[1:] == ["stop"]:
            on_stop(data)
    except Exception as e:  # a broken check must never break the session
        sys.stderr.write(f"cross_check_auto: {e}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
