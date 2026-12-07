"""Проба 005, шаг 3: что пришло из Wikidata — покрытие паспорта и частоты классов.

Запуск: python prototype/tools/probe_kind/stats.py <passports.jsonl> <classes.tsv>
Пишет список классов (значений P31) по убыванию частоты: идентификатор, сколько знаний.
"""
import json, sys
from collections import Counter

recs = [json.loads(l) for l in open(sys.argv[1], encoding="utf-8")]
n = len(recs)
c = Counter()
for r in recs:
    for q in set(r["p31"]):
        c[q] += 1
print("знаний:", n)
print("не найдено:", sum(r["missing"] for r in recs), "переименовано (слияние):", sum(r["to"] != r["id"] for r in recs))
print("есть русское название:", sum(bool(r["label"]) for r in recs))
print("есть русское описание:", sum(bool(r["desc"]) for r in recs))
print("есть русские синонимы:", sum(bool(r["aliases"]) for r in recs))
print("есть P31:", sum(bool(r["p31"]) for r in recs))
print("нет P31, есть P279:", sum((not r["p31"]) and bool(r["p279"]) for r in recs))
print("нет ни P31, ни P279:", sum((not r["p31"]) and (not r["p279"]) for r in recs))
print("несколько P31:", sum(len(set(r["p31"])) > 1 for r in recs))
print("разных классов:", len(c))
tot, cum = sum(1 for r in recs if r["p31"]), 0
order = c.most_common()
for k in (50, 100, 200, 300, 500, 1000):
    top = set(q for q, _ in order[:k])
    print("верхние", k, "классов покрывают знаний с P31:", sum(1 for r in recs if set(r["p31"]) & top), "из", tot)
with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as f:
    for q, k in order:
        f.write("%s\t%d\n" % (q, k))
