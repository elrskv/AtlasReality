"""Проба 010: превращает результаты проб 007 и 009 в SQL, который кладёт их в слой автора.

Запуск: python -I prototype/tools/probe_schema/fill.py <файл fill.sql>
Берёт prototype/tools/probe_links/result.json (смешанный способ, десять знаний)
и prototype/tools/probe_route/result.json (маршруты по памяти, шесть вопросов).
"""
import json, os, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
sys.stdout.reconfigure(encoding="utf-8")
FAMILY = {"родство": "родство и спор", "спор": "родство и спор"}  # ИИ делит шестое семейство надвое
KNOWN = {"устройство", "причина", "объяснение", "история", "применение", "родство и спор"}


def read(*parts):
    with open(os.path.join(HERE, "..", *parts), encoding="utf-8") as f:
        return json.load(f)


def call(func, obj):
    text = json.dumps(obj, ensure_ascii=False)
    assert "$j$" not in text
    return "select probe.%s($j$%s$j$::jsonb);" % (func, text)


lines = ["\\encoding UTF8", "begin;"]
families = Counter()
for item in read("probe_links", "result.json")["знания"]:
    m = item["mixed"]
    links = []
    for x in m["связи"]:
        fam = FAMILY.get(x["семейство"].strip().lower(), x["семейство"].strip().lower())
        families[fam] += 1
        links.append({"to": x["to"], "family": fam, "kind": x["вид"], "claim": x["утверждение"], "mark": x.get("пометка ИИ")})
    lines.append(call("load_card", {"title": item["знание"], "model": "sonnet", "prompt": "проба 007, смешанный способ", "description": m["описание"],
                                    "mentions": [{"to": x["to"]} for x in m["упоминания в описании"]], "links": links}))
unknown = set(families) - KNOWN
if unknown:
    sys.exit("семейства не из шести: %s" % unknown)
for n, qn in enumerate(read("probe_route", "result.json")["вопросы"]):
    r = qn["из головы"]
    lines.append(call("load_route", {"q": qn["вопрос"], "answer": r["ответ"], "model": "sonnet", "prompt": "проба 009, по памяти", "walk": n == 0,
                                     "steps": [{"name": s["как назвал ИИ"], "why": s["зачем"]} for s in r["шаги"]]}))
lines.append("commit;")
with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(lines) + "\n")
print("записано", OUT, "| семейства:", dict(families))
