"""Проба 005, шаг 5: вид знания по классам Wikidata.

Правило: от каждого класса знания (P31) идём вверх по надклассам (P279) и ищем ближайший
«корень» — класс, которому вид назначен вручную. Побеждает ближайший корень; при равенстве —
вид, стоящий раньше в списке ORDER. Знание без P31, но с P279 само является классом: для него
поиск идёт от его надклассов, а если корень не найден — это понятие.

Запуск: python prototype/tools/probe_kind/classify.py <passports.jsonl> <classes.jsonl> <sample.tsv> <result.json> <kinds.tsv>
"""
import json, random, sys
from collections import Counter, defaultdict

PASS, CLS, SAMPLE, RES, OUT = sys.argv[1:6]
DEPTH = 8
ORDER = ["человек", "обзор", "событие", "произведение", "организация", "место", "природный объект", "артефакт", "понятие"]
ROOTS = {
    "человек": "Q5",
    "обзор": "Q13406463 Q18340514 Q80096233 Q17524420 Q74817647 Q15474042 Q15221623 Q26213387 Q46135307",
    "событие": "Q1190554 Q1656682 Q27020041 Q18608583 Q114609228 Q26887310 Q198 Q178561",
    "произведение": "Q386724 Q17537576 Q7725634 Q11424 Q482994 Q2188189 Q7397 Q7889 Q95074 Q15632617 Q3305213 Q1002697 Q14659",
    "организация": "Q43229 Q16334295 Q215380 Q4830453 Q783794 Q41710 Q13417114 Q176799",
    "место": "Q2221906 Q618123 Q56061 Q486972 Q17334923 Q27096213 Q811979 Q41176 Q79007 Q34442 Q3024240",
    "природный объект": "Q16521 Q23038290 Q6999 Q7239 Q113145171 Q11173 Q7187 Q8054 Q12089225 Q67206785",
    "артефакт": "Q16686448 Q2424752 Q42889 Q39546 Q11446 Q11436 Q40218 Q34379 Q3231690 Q15142894 Q100710213 Q15056993 Q559026",
    "понятие": "Q151885 Q483247 Q17737 Q11862829 Q12136 Q112193867 Q47574 Q24034552 Q2996394 Q1914636 Q28640 Q12737077 Q4164871 Q34770 Q9174 Q355567 Q618779 Q11344",
}
root_kind = {q: k for k, v in ROOTS.items() for q in v.split()}

C = {}
for l in open(CLS, encoding="utf-8"):
    r = json.loads(l)
    C[r["id"]] = r
name = lambda q: (C.get(q, {}).get("ru") or C.get(q, {}).get("en") or q)

memo = {}


def nearest(q):
    """(distance, kind) of the nearest root above class q, or None."""
    if q in memo:
        return memo[q]
    seen, layer, best = {q}, [q], None
    for d in range(DEPTH + 1):
        hits = [root_kind[x] for x in layer if x in root_kind]
        if hits:
            best = (d, min(hits, key=ORDER.index))
            break
        nxt = []
        for x in layer:
            for up in C.get(x, {}).get("p279", []):
                if up not in seen:
                    seen.add(up)
                    nxt.append(up)
        layer = nxt
        if not layer:
            break
    memo[q] = best
    return best


def kind_of(r):
    if r["p31"]:
        found = [x for x in (nearest(q) for q in set(r["p31"])) if x]
        how = "по классу"
    elif r["p279"]:
        found = [(x[0] + 1, x[1]) for x in (nearest(q) for q in set(r["p279"])) if x]
        how = "само класс"
        if not found:
            return "понятие", how, 0
    else:
        return "не определено", "нет классов", 0
    if not found:
        return "не определено", "корень не найден", 0
    d, k = min(found, key=lambda x: (x[0], ORDER.index(x[1])))
    return k, how, d


titles = {l.split("\t")[0]: l.rstrip("\n").split("\t")[2] for l in open(SAMPLE, encoding="utf-8")}
recs = [json.loads(l) for l in open(PASS, encoding="utf-8")]
rows, by_kind, how_c, dist_c, miss = [], defaultdict(list), Counter(), Counter(), Counter()
for r in recs:
    k, how, d = kind_of(r)
    how_c[how] += 1
    dist_c[d] += 1
    row = (r["id"], titles.get(r["id"], ""), k, how, d, r["desc"] or "", "; ".join(name(q) for q in r["p31"]) or "; ".join("подкласс: " + name(q) for q in r["p279"]))
    rows.append(row)
    by_kind[k].append(row)
    if how == "корень не найден":
        for q in set(r["p31"]):
            miss[q] += 1

with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    for row in rows:
        f.write("\t".join(str(x) for x in row) + "\n")

random.seed(5)
res = {
    "знаний": len(recs),
    "виды": {k: len(by_kind[k]) for k in ORDER + ["не определено"]},
    "как определён": dict(how_c),
    "шагов до корня": {str(k): v for k, v in sorted(dist_c.items())},
    "частые классы без корня": [[name(q), n] for q, n in miss.most_common(40)],
    "примеры": {k: [[t, d, c] for _, t, _, _, _, d, c in random.sample(by_kind[k], min(60 if k in ("понятие", "не определено") else 25, len(by_kind[k])))] for k in ORDER + ["не определено"]},
}
json.dump(res, open(RES, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps({k: res[k] for k in ("знаний", "виды", "как определён", "шагов до корня", "частые классы без корня")}, ensure_ascii=False, indent=1))
