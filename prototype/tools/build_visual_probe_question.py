"""Собирает prototype/visual-probe-question.html: routes.json и подсказка для маршрута -> шаблон.

Запуск: python prototype/tools/build_visual_probe_question.py
"""
import json, os

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
routes = json.load(open(os.path.join(here, "routes.json"), encoding="utf-8"))
prompt = " ".join(open(os.path.join(here, "tools", "route_prompt.txt"), encoding="utf-8").read().split())
html = open(os.path.join(here, "visual-probe-question.src.html"), encoding="utf-8").read()
esc = lambda v: json.dumps(v, ensure_ascii=False).replace("<", "\\u003c")
assert "/*ROUTES*/null" in html and '/*PROMPT*/""' in html
html = html.replace("/*ROUTES*/null", esc(routes)).replace('/*PROMPT*/""', esc(prompt))
open(os.path.join(here, "visual-probe-question.html"), "w", encoding="utf-8").write(html)
print(len(routes), "маршрута;", len(html), "байт")
