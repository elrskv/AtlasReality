"""Не даёт писать код продукта (папка src/), пока нет утверждённой спеки в работе.

Вызывается Claude Code перед Edit/Write/NotebookEdit: на вход приходит JSON с путём файла.
Код возврата 2 блокирует правку, текст из stderr показывается ассистенту.
"""
import json
import os
import re
import sys


def main():
    try:
        data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    except Exception:
        return 0
    root = os.path.abspath(os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or os.getcwd())
    ti = data.get("tool_input") or {}
    path = ti.get("file_path") or ti.get("notebook_path") or ""
    if not path:
        return 0
    full = os.path.abspath(path if os.path.isabs(path) else os.path.join(root, path))
    try:
        rel = os.path.relpath(full, root).replace("\\", "/")
    except ValueError:
        return 0
    if not rel.lower().startswith("src/"):
        return 0
    specs = os.path.join(root, "docs", "specs")
    if os.path.isdir(specs):
        for name in sorted(os.listdir(specs)):
            if not re.match(r"\d{3}-.*\.md$", name):
                continue
            with open(os.path.join(specs, name), encoding="utf-8") as f:
                head = f.read(2000)
            m = re.search(r"\*\*Статус:\*\*\s*([^\n\r]+)", head)
            if m and m.group(1).strip().lower().startswith(("утверждена", "реализована")):
                return 0
    sys.stderr.buffer.write((
        "Правка в src/ остановлена: нет ни одной спеки в статусе «утверждена» или «реализована». "
        "По процессу docs/process/sdd.ru.md код продукта пишется только по утверждённой автором спеке. "
        "Пробы и одноразовый код — в prototype/. Не обходи это правило другими инструментами; скажи автору.\n"
    ).encode("utf-8"))
    return 2


sys.exit(main())
