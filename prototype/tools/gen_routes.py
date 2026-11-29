"""Проба 003, версия 7: маршруты-созвездия для готовых вопросов. Пишет prototype/routes.json.

Запуск: python prototype/tools/gen_routes.py
"""
import json, os, re, shutil, subprocess
from concurrent.futures import ThreadPoolExecutor

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SYSTEM = open(os.path.join(here, "tools", "route_prompt.txt"), encoding="utf-8").read()
QUESTIONS = ["Почему небо голубое?", "Откуда взялись деньги?", "Почему мы видим сны?"]
exe = shutil.which("claude")


def ask(q):
    cmd = [exe, "-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--disable-slash-commands",
           "--no-session-persistence", "--system-prompt", "Отвечай только JSON.", "--model", "sonnet"]
    # the instructions travel on stdin: a multi-line argument does not survive claude.cmd on Windows
    r = subprocess.run(cmd, input=(SYSTEM + " Вопрос: " + q).encode("utf-8"), capture_output=True)
    text = json.loads(r.stdout.decode("utf-8"))["result"].strip()
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise SystemExit("не JSON: " + text[:300] + " | " + r.stderr.decode("utf-8", "replace")[:300])
    route = json.loads(m.group(0))
    route["q"] = q
    return route


with ThreadPoolExecutor(3) as ex:
    routes = list(ex.map(ask, QUESTIONS))
json.dump(routes, open(os.path.join(here, "routes.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
for r in routes:
    print(r["q"], "->", [s["title"] for s in r["steps"]])
