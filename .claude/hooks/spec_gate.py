"""Не даёт писать код продукта (папка src/), пока нет утверждённой спеки своей стороны.

Код неба (src/sky/) — по спеке фронтенда из docs/specs/frontend/, остальной src/ — по спеке
бэкенда из docs/specs/backend/ (обсуждение 2, §78; дополнение 1.3 к процессу).

Вызывается Claude Code перед Edit/Write/NotebookEdit: на вход приходит JSON с путём файла.
Код возврата 2 блокирует правку, текст из stderr показывается ассистенту.
"""
import json
import os
import re
import sys

STATUS = re.compile(r"\*\*Статус:\*\*\s*([^\n\r]+)")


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
    side, letter = ("frontend", "F") if rel.lower().startswith("src/sky/") else ("backend", "B")
    name_re = re.compile(letter + r"\d{3}-.*\.md$")
    specs = os.path.join(root, "docs", "specs", side)
    if os.path.isdir(specs):
        for name in sorted(os.listdir(specs)):
            if not name_re.match(name):
                continue
            with open(os.path.join(specs, name), encoding="utf-8") as f:
                head = f.read(2000)
            m = STATUS.search(head)
            if m and m.group(1).strip().lower().startswith(("утверждена", "реализована")):
                return 0
    sys.stderr.buffer.write((
        f"Правка в {rel} остановлена: в docs/specs/{side}/ нет ни одной спеки в статусе «утверждена» или «реализована». "
        "Код неба (src/sky/) пишется по утверждённой спеке фронтенда, остальной src/ — по утверждённой спеке бэкенда "
        "(docs/process/sdd.ru.md, дополнение 1.3). "
        "Пробы и одноразовый код — в prototype/. Не обходи это правило другими инструментами; скажи автору.\n"
    ).encode("utf-8"))
    return 2


sys.exit(main())
