"""Собирает prototype/visual-probe-question.html: routes.json и подсказка для маршрута -> шаблон.

Запуск: python prototype/tools/build_visual_probe_question.py
"""
import json, os

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
routes = json.load(open(os.path.join(here, "routes.json"), encoding="utf-8"))
prompt = " ".join(open(os.path.join(here, "tools", "route_prompt.txt"), encoding="utf-8").read().split())
esc = lambda v: json.dumps(v, ensure_ascii=False).replace("<", chr(92) + "u003c")
cards = json.load(open(os.path.join(here, "cards.json"), encoding="utf-8"))
card_prompt = " ".join(open(os.path.join(here, "tools", "card_prompt.txt"), encoding="utf-8").read().split())
for name in ("visual-probe-question", "visual-probe-question-3d"):
    html = open(os.path.join(here, name + ".src.html"), encoding="utf-8").read()
    assert "/*ROUTES*/null" in html and '/*PROMPT*/""' in html
    html = html.replace("/*ROUTES*/null", esc(routes)).replace('/*PROMPT*/""', esc(prompt))
    html = html.replace("/*CARDS*/{}", esc(cards)).replace('/*CARDPROMPT*/""', esc(card_prompt))
    open(os.path.join(here, name + ".html"), "w", encoding="utf-8").write(html)
    print(name, len(routes), "маршрута;", len(html), "байт")
