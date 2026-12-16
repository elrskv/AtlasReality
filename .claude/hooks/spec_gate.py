"""Не даёт писать код продукта (папка src/), пока нет основания своей стороны.

Основание — утверждённая спека своей стороны: код неба (src/sky/) — по спеке фронтенда из
docs/specs/frontend/, остальной src/ — по спеке бэкенда из docs/specs/backend/ (обсуждение 2, §78;
дополнение 1.3 к процессу). Или — пункт техдолга (§178, дополнение 1.4): строка docs/tech-debt.ru.md,
открытая словом автора (в «Основании» есть §N), со статусом «в работе» и стороной, совпадающей с путём:
«фронтенд» — только src/sky/, «бэкенд» — только папки src/Atlas.*/ (файлы в корне src/ — только по спеке).

Вызывается Claude Code перед Edit/Write/NotebookEdit: на вход приходит JSON с путём файла.
Код возврата 2 блокирует правку, текст из stderr показывается ассистенту. Любой сбой самой проверки
блокирует правку: Claude Code пропускает правку при любом коде, кроме 2.
"""
import json
import os
import re
import sys

STATUS = re.compile(r"\*\*Статус:\*\*\s*([^\n\r]+)")
AUTHOR_WORD = re.compile(r"§\s*\d+")
# «в работе», затем конец ячейки или знак: «в работе: …», «в работе (…)»; не «в работе не будет».
IN_WORK = re.compile(r"в работе\s*(?:$|[:;.,(—–-])")
HEADER = ("№", "Сторона", "Основание", "Статус")
BACKEND_DIR = re.compile(r"src/atlas\.[^/]+/")


def spec_basis(root, side, letter):
    """Утверждённая или реализованная спека стороны."""
    name_re = re.compile(letter + r"\d{3}-.*\.md$")
    specs = os.path.join(root, "docs", "specs", side)
    if not os.path.isdir(specs):
        return False
    for name in sorted(os.listdir(specs)):
        if not name_re.match(name):
            continue
        with open(os.path.join(specs, name), encoding="utf-8") as f:
            head = f.read(2000)
        m = STATUS.search(head)
        if m and m.group(1).strip().lower().startswith(("утверждена", "реализована")):
            return True
    return False


def cells_of(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def debt_basis(root, rel):
    """Пункт техдолга «в работе» той стороны, которой принадлежит путь (§178). Номер пункта или None."""
    lower = rel.lower()
    if lower.startswith("src/sky/"):
        side_word = "фронтенд"
    elif BACKEND_DIR.match(lower):
        side_word = "бэкенд"
    else:
        return None  # прочий src/ (инструменты, файлы в корне src/) — только по спеке
    try:
        with open(os.path.join(root, "docs", "tech-debt.ru.md"), encoding="utf-8") as f:
            lines = f.read().splitlines()
    except (OSError, ValueError):
        return None
    # Столбцы берутся по заголовку таблицы; без заголовка основания нет.
    index = None
    for line in lines:
        if index is None:
            if line.startswith("|"):
                head = cells_of(line)
                if all(h in head for h in HEADER):
                    index = {h: head.index(h) for h in HEADER}
                    width = len(head)
            continue
        if not line.startswith("| TD-"):
            continue
        cells = cells_of(line)
        if len(cells) != width:  # лишняя «|» в ячейке — строка не читается, а не угадывается
            continue
        side, basis = cells[index["Сторона"]], cells[index["Основание"]]
        status = cells[index["Статус"]].lower()
        if side.lower() == side_word and AUTHOR_WORD.search(basis) and IN_WORK.match(status):
            return cells[index["№"]]
    return None


def main():
    try:
        data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    except Exception:
        return 0
    root = os.path.realpath(os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or os.getcwd())
    ti = data.get("tool_input") or {}
    path = ti.get("file_path") or ti.get("notebook_path") or ""
    if not path:
        return 0
    full = os.path.realpath(path if os.path.isabs(path) else os.path.join(root, path))
    try:
        rel = os.path.relpath(full, root).replace("\\", "/")
    except ValueError:
        # Другой диск или путь вида \\?\…: если он ведёт в src/, правка не проходит.
        return 2 if "/src/" in path.replace("\\", "/").lower() else 0
    if not rel.lower().startswith("src/"):
        return 0
    side, letter = ("frontend", "F") if rel.lower().startswith("src/sky/") else ("backend", "B")
    if spec_basis(root, side, letter) or debt_basis(root, rel):
        return 0
    sys.stderr.buffer.write((
        f"Правка в {rel} остановлена: в docs/specs/{side}/ нет спеки в статусе «утверждена» или «реализована», "
        "и в docs/tech-debt.ru.md нет пункта этой стороны со статусом «в работе», открытого словом автора (§N). "
        "Код неба (src/sky/) пишется по утверждённой спеке фронтенда, остальной src/ — по утверждённой спеке бэкенда "
        "(docs/process/sdd.ru.md, дополнение 1.3) или по пункту техдолга в работе (дополнение 1.4, §178). "
        "Пробы и одноразовый код — в prototype/. Не обходи это правило другими инструментами; скажи автору.\n"
    ).encode("utf-8"))
    return 2


try:
    code = main()
except Exception as e:
    sys.stderr.write(f"spec_gate failed ({type(e).__name__}); edit blocked. Tell the author.\n")
    code = 2
sys.exit(code)
