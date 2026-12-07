"""Проба 007: сверить ответы ИИ с базой — реестром имён и ссылками из текста статей.

Для каждой связи и каждого знания, названного в описании, определяет исход:
  подтверждена     — такое знание есть, и статья на него ссылается;
  новая связь      — знание в реестре есть, а ссылки из статьи нет;
  неоднозначность  — название ведёт на страницу значений;
  вне реестра      — статьи с таким названием нет.

Запуск: python -I prototype/tools/probe_links/check.py <папка с результатом parse.py> <clickstream-ruwiki-*.tsv.gz> <папка пробы с answer_*.json>
Пишет result.json рядом с собой.
"""
import gzip, json, os, re, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, CLICKS, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
sys.stdout.reconfigure(encoding="utf-8")
FAMILIES = ["устройство", "причина", "объяснение", "история", "применение", "родство и спор"]
PLACES = {"L": "вводная часть", "B": "основной текст", "T": "карточка", "X": "справочный раздел", "R": "сноска"}
MENTION_RX = re.compile(r"\[\[([^\[\]|]+)(?:\|[^\[\]]*)?\]\]")
HUB = 10000


def fold(s):
    return " ".join(s.replace("_", " ").split()).lower().replace("ё", "е")


t2i, title, disambig, folded = {}, {}, set(), {}
for line in open(os.path.join(SRC, "pages.tsv"), encoding="utf-8"):
    p = line.split("\t", 4)
    t2i[p[1]] = int(p[0])
    title[int(p[0])] = p[1]
    if p[3] == "D":
        disambig.add(int(p[0]))
for line in open(os.path.join(SRC, "redirects.tsv"), encoding="utf-8"):
    p = line.rstrip("\n").split("\t")
    tid = t2i.get(p[2].split("#", 1)[0])
    if tid is not None and tid in title:
        t2i.setdefault(p[1], tid)
for t, i in t2i.items():
    folded.setdefault(fold(t), i)


def resolve(name):
    name = " ".join(name.replace("_", " ").split())
    if not name:
        return None
    return t2i.get(name) or t2i.get(name[0].upper() + name[1:]) or folded.get(fold(name))


items = json.load(open(os.path.join(OUT, "candidates.json"), encoding="utf-8"))
answers = {m: json.load(open(os.path.join(OUT, "answer_%s.json" % m), encoding="utf-8")) for m in ("head", "mixed")}
ids = {it["id"] for it in items}

# цели, для которых нужно число входящих ссылок
wanted = set()
for ans in answers.values():
    for a in ans:
        for name in [l.get("to", "") for l in a.get("links", [])] + MENTION_RX.findall(a.get("description", "")):
            tid = resolve(name)
            if tid is not None:
                wanted.add(tid)

text_links, incoming = {}, Counter()
for line in open(os.path.join(SRC, "links.tsv"), encoding="utf-8"):
    parts = line.rstrip("\n").split("\t")
    pid = int(parts[0])
    seen = set()
    for x in parts[1:]:
        tid = t2i.get(x[1:])
        if tid in wanted and tid != pid and tid not in seen:
            seen.add(tid)
            incoming[tid] += 1
    if pid in ids:
        d = {}
        for x in parts[1:]:
            tid = t2i.get(x[1:])
            if tid is not None and tid not in d:
                d[tid] = x[0]
        text_links[pid] = d

clicks = {}
with gzip.open(CLICKS, "rt", encoding="utf-8") as f:
    for line in f:
        prev, curr, typ, n = line.rstrip("\n").split("\t")
        if typ == "link":
            a = t2i.get(prev.replace("_", " "))
            if a in ids:
                b = t2i.get(curr.replace("_", " "))
                if b is not None:
                    clicks[(a, b)] = clicks.get((a, b), 0) + int(n)


def judge(pid, name):
    tid = resolve(name)
    if tid is None:
        return {"to": name, "исход": "вне реестра"}
    r = {"to": name, "статья": title[tid], "входящих": incoming[tid], "переходов читателей": clicks.get((pid, tid), 0)}
    if tid in disambig:
        r["исход"] = "неоднозначность"
    elif tid == pid:
        r["исход"] = "само знание"
    elif tid in text_links.get(pid, {}):
        r["исход"] = "подтверждена"
        r["место"] = PLACES[text_links[pid][tid]]
    else:
        r["исход"] = "новая связь"
    r["id"] = tid
    return r


res = {"знания": [], "итог": {}}
total = {m: Counter() for m in answers}
total_desc = {m: Counter() for m in answers}
kinds = {m: set() for m in answers}
for n, it in enumerate(items):
    pid = it["id"]
    given = {resolve(c["title"]) for c in it["candidates"]}
    top = [b for (a, b), _ in sorted(((k, v) for k, v in clicks.items() if k[0] == pid), key=lambda kv: -kv[1])[:10]]
    row = {"знание": it["title"], "кандидатов в базе": it["candidates_total"], "кандидатов в запросе": len(it["candidates"])}
    picked = {}
    for m, ans in answers.items():
        a = next((x for x in ans if x.get("title") == it["title"]), ans[n] if n < len(ans) else {})
        links = []
        for l in a.get("links", []):
            j = judge(pid, l.get("to", ""))
            j.update({"семейство": l.get("family"), "вид": l.get("kind"), "утверждение": l.get("claim")})
            if m == "mixed":
                j["пометка ИИ"] = l.get("source")
                j["был в запросе"] = j.get("id") in given
                total[m]["пометка «список», а в запросе нет"] += l.get("source") == "список" and not j["был в запросе"]
                total[m]["пометка «своё»"] += l.get("source") == "своё"
            total[m][j["исход"]] += 1
            total[m]["связей"] += 1
            total[m]["неверное семейство"] += l.get("family") not in FAMILIES
            total[m]["узловая статья (10 000+ входящих)"] += j.get("входящих", 0) >= HUB
            total[m]["по связи ходят читатели"] += j.get("переходов читателей", 0) > 0
            kinds[m].add((l.get("kind") or "").strip().lower())
            links.append(j)
        mentions = [judge(pid, x) for x in dict.fromkeys(MENTION_RX.findall(a.get("description", "")))]
        for j in mentions:
            total_desc[m][j["исход"]] += 1
            total_desc[m]["упоминаний"] += 1
        picked[m] = {j["id"] for j in links if "id" in j}
        total[m]["из десяти самых ходовых переходов"] += len(picked[m] & set(top))
        total[m]["самых ходовых переходов всего"] += len(top)
        row[m] = {"описание": a.get("description", ""), "упоминания в описании": [{k: v for k, v in j.items() if k != "id"} for j in mentions],
                  "связи": [{k: v for k, v in j.items() if k != "id"} for j in links]}
    row["общих связей у двух способов"] = len(picked["head"] & picked["mixed"])
    total["head"]["общих с другим способом"] += row["общих связей у двух способов"]
    row["куда ходят читатели"] = [[title[b], clicks[(pid, b)]] for b in top]
    res["знания"].append(row)

for m in answers:
    total[m]["разных видов связи"] = len(kinds[m])
    res["итог"][{"head": "из головы", "mixed": "смешанный"}[m]] = {"связи": dict(total[m]), "упоминания в описании": dict(total_desc[m])}
json.dump(res, open(os.path.join(HERE, "result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps(res["итог"], ensure_ascii=False, indent=1))
for row in res["знания"]:
    print("\n== %s  (кандидатов %d, общих связей %d)" % (row["знание"], row["кандидатов в базе"], row["общих связей у двух способов"]))
    for m, name in (("head", "из головы"), ("mixed", "смешанный")):
        print("  %s:" % name)
        for j in row[m]["связи"]:
            print("    %-16s %-44s %-14s %s%s" % (j["исход"], j["to"][:44], j.get("семейство"), j.get("вид"),
                                                 "  [своё]" if j.get("пометка ИИ") == "своё" else ""))
        bad = [j["to"] + " — " + j["исход"] for j in row[m]["упоминания в описании"] if j["исход"] != "подтверждена"]
        print("    в описании упомянуто %d, не подтверждено: %s" % (len(row[m]["упоминания в описании"]), "; ".join(bad) or "нет"))
