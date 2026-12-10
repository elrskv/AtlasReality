"""Stops shell commands that write product code (src/) - TD-27.

Product code changes only through Edit and Write, so that spec_gate.py sees every change
(CLAUDE.md, "Process"; journal of 11 December 2026). A shell command that names a path under
src/ and also carries a writing construct (sed -i, a redirect into src/, tee, a heredoc, a script
that writes files, cp/mv into src/) is blocked. Builds, tests, git and reading stay allowed.

Called by Claude Code before Bash and PowerShell: JSON with the command on stdin.
Exit code 2 blocks the command; stderr is shown to the assistant.
"""
import json
import re
import sys

SRC = r"(?:^|[\s'\"=:(/\\.])src[/\\][\w.-]"  # a real path, not the word `src/` in a message
HAS_SRC = re.compile(SRC, re.I)

# Writing constructs; each is checked only when the command names src/.
WRITERS = [
    (re.compile(r"\bsed\b[^|;&\n]*\s-[a-zA-Z]*i", re.I), "sed -i"),
    (re.compile(r"\bperl\b[^|;&\n]*\s-[a-zA-Z]*i", re.I), "perl -i"),
    (re.compile(r">>?\s*['\"]?[^\s'\"|;&]*src[/\\]", re.I), "a redirect into src/"),
    (re.compile(r"\btee\b[^|;&\n]*src[/\\]", re.I), "tee into src/"),
    (re.compile(r"<<-?\s*['\"]?\w+", re.I), "a heredoc"),
    (re.compile(r"\b(?:cp|mv|install|rsync|Copy-Item|Move-Item)\b[^|;&\n]*src[/\\][^\s|;&]*\s*$", re.I | re.M), "a copy or move into src/"),
    (re.compile(r"\.write(?:_text|_bytes)?\s*\(|\bwriteFile(?:Sync)?\s*\(|\bopen\s*\([^)]*['\"][wa]\+?['\"]", re.I), "a script that writes files"),
    (re.compile(r"\b(?:Set-Content|Add-Content|Out-File|New-Item)\b", re.I), "a PowerShell write"),
    (re.compile(r"\b(?:git\s+apply|patch)\b", re.I), "a patch"),
]

# Commands whose writes under src/ are their own business (builds, tests, git history).
ALLOWED_HEAD = re.compile(r"^\s*(?:cd\s+[^;&|]+(?:&&|;)\s*)*(?:git|dotnet|npm|npx|node_modules[/\\]\.bin[/\\]\S+)\b", re.I)


def main():
    try:
        data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    except Exception:
        return 0
    cmd = (data.get("tool_input") or {}).get("command") or ""
    if not cmd or not HAS_SRC.search(cmd):
        return 0
    if ALLOWED_HEAD.match(cmd) and not re.search(r"(?:&&|\|\||;|\|)", cmd):
        return 0
    tool_first = bool(ALLOWED_HEAD.match(cmd))
    for pattern, what in WRITERS:
        if tool_first and what == "a heredoc":
            continue  # git commit -F- <<EOF with paths in the message
        if pattern.search(cmd):
            sys.stderr.buffer.write((
                f"Command stopped: it names src/ and contains {what}. Product code (src/) changes only "
                "through the Edit and Write tools, so the spec gate sees every change (TD-27). "
                "Redo the change with Edit or Write. Do not route around this rule with another tool or "
                "a script file; if the check is wrong, say so to the product-owner session.\n"
            ).encode("utf-8"))
            return 2
    return 0


sys.exit(main())
