"""Probe 011: names the AI gave from memory in probe 007 that differ from the article title.

Reads prototype/tools/probe_links/result.json and writes SQL that fills probe_vec.real_007
(said, target_title, outcome, context_title). One-off code.

Usage: python -I real_cases_007.py <result.json> <out.sql>
"""
import json
import re
import sys


def norm(s):
    return re.sub(r"\s+", " ", s.strip()).lower().replace("ё", "е")


def q(s):
    return "null" if s is None else "$r$" + s + "$r$"


data = json.load(open(sys.argv[1], encoding="utf-8"))
rows, seen = [], set()
for k in data["знания"]:
    for part in ("связи", "упоминания в описании"):
        for s in k["head"][part]:
            said, article, outcome = s["to"], s.get("статья"), s.get("исход")
            if norm(said) in seen:
                continue
            if outcome == "вне реестра":
                rows.append((said, None, "created", k["знание"]))
            elif article and norm(said) != norm(article):
                rows.append((said, article, "synonym", k["знание"]))
            else:
                continue
            seen.add(norm(said))

with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as f:
    f.write("drop table if exists probe_vec.real_007;\n")
    f.write("create table probe_vec.real_007 (said text, target_title text, outcome text, context_title text);\n")
    for r in rows:
        f.write("insert into probe_vec.real_007 values (" + ", ".join(q(x) for x in r) + ");\n")
print(len(rows), "rows")
