"""Проба 003, версия 9: карточки со связями для знаний из готовых маршрутов. Пишет prototype/cards.json.

Запуск: python prototype/tools/gen_cards.py
"""
import json, os, re, shutil, subprocess
from concurrent.futures import ThreadPoolExecutor

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROMPT = " ".join(open(os.path.join(here, "tools", "card_prompt.txt"), encoding="utf-8").read().split())
NAMES = {"physics": "Физика", "chem": "Химия", "life": "Жизнь", "cosmos": "Космос", "earth": "Земля", "math": "Математика", "tech": "Техника", "society": "Общество", "mind": "Мышление"}
routes = json.load(open(os.path.join(here, "routes.json"), encoding="utf-8"))
out_path = os.path.join(here, "cards.json")
cards = json.load(open(out_path, encoding="utf-8")) if os.path.exists(out_path) else {}
todo = {s["title"].strip().lower(): s for r in routes for s in r["steps"]}
todo = [s for k, s in todo.items() if k not in cards]
exe = shutil.which("claude")


def ask(s):
    cmd = [exe, "-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--disable-slash-commands",
           "--no-session-persistence", "--system-prompt", "Отвечай только JSON.", "--model", "sonnet"]
    # the instructions travel on stdin: a multi-line argument does not survive claude.cmd on Windows
    q = PROMPT + " Знание: " + s["title"] + ". Область: " + NAMES.get(s["domain"], "") + "."
    try:
        r = subprocess.run(cmd, input=q.encode("utf-8"), capture_output=True)
        text = json.loads(r.stdout.decode("utf-8"))["result"]
        return s["title"], json.loads(re.search(r"\{.*\}", text, re.S).group(0))
    except Exception as e:  # one failed card must not lose the rest
        return s["title"], None


with ThreadPoolExecutor(6) as ex:
    for title, card in ex.map(ask, todo):
        print(title, "->", len(card["links"]) if card else "не получилось")
        if card:
            cards[title.strip().lower()] = card
json.dump(cards, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(cards), "карточек")
