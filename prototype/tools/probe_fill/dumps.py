"""Проба 004, способ 3: что лежит в выгрузках русской Википедии и сколько времени занимает их разбор.

Читает сжатые таблицы потоком, на диск ничего не распаковывает, в базу не грузит. Считает: сколько статей,
сколько из них похожи на знания, синонимы, идентификаторы Wikidata, связи между статьями, категории.

Запуск: python prototype/tools/probe_fill/dumps.py <папка с ruwiki-latest-*.sql.gz>
Пишет result_dumps.json рядом с собой.
"""
import gzip, json, os, random, re, sys, time
from array import array

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1]
STR = rb"'((?:[^'\\]|\\.)*)'"
TIMES = {}


def rows(table, want):
    """Yield tuples of the wanted columns (bytes) for every row of a dump table."""
    path = os.path.join(SRC, "ruwiki-latest-%s.sql.gz" % table)
    t0, cols, rx, idx = time.time(), [], None, None
    with gzip.open(path, "rb") as f:
        for line in f:
            if rx is None:
                m = re.match(rb"\s+`(\w+)` (\w+)", line)
                if m:
                    cols.append((m.group(1).decode(), m.group(2).decode()))
                if line.startswith(b"INSERT INTO"):
                    parts = [rb"(-?\d+|NULL)" if t.endswith("int") else rb"(-?[\d.eE+-]+|NULL)" if t in ("double", "float", "decimal") else rb"(?:" + STR + rb"|NULL)" for _, t in cols]
                    rx = re.compile(rb"\(" + rb",".join(parts) + rb"\)")
                    names = [c for c, _ in cols]
                    idx = [names.index(w) for w in want]
            if rx is not None:  # rows follow the INSERT line, one or many per line
                for r in rx.finditer(line):
                    g = r.groups()
                    yield tuple(g[i] for i in idx)
    TIMES[table] = round(time.time() - t0)
    print(table, TIMES[table], "с", flush=True)


def columns(table):
    cols = []
    with gzip.open(os.path.join(SRC, "ruwiki-latest-%s.sql.gz" % table), "rb") as f:
        for line in f:
            m = re.match(rb"\s+`(\w+)` (\w+)", line)
            if m:
                cols.append(m.group(1).decode())
            if line.startswith(b"INSERT INTO"):
                return cols
    return cols


# 1. pages
title2id, cat2id, id2title = {}, {}, {}
maxid = 0
pages = []
for pid, ns, title, redir, ln in rows("page", ["page_id", "page_namespace", "page_title", "page_is_redirect", "page_len"]):
    pid = int(pid)
    maxid = max(maxid, pid)
    if ns == b"0":
        title2id[title] = pid
        pages.append((pid, redir == b"1", int(ln)))
        id2title[pid] = title
    elif ns == b"14":
        cat2id[title] = pid
is_article = bytearray(maxid + 1)
is_redirect = bytearray(maxid + 1)
length = array("I", bytes(4 * (maxid + 1)))
for pid, redir, ln in pages:
    (is_redirect if redir else is_article)[pid] = 1
    length[pid] = ln
n_articles, n_redirects = sum(is_article), sum(is_redirect)
del pages

# 2. page properties
has_qid, disambig, hidden_cat = bytearray(maxid + 1), bytearray(maxid + 1), set()
for pid, name in rows("page_props", ["pp_page", "pp_propname"]):
    pid = int(pid)
    if pid > maxid:
        continue
    if name == b"wikibase_item":
        has_qid[pid] = 1
    elif name == b"disambiguation":
        disambig[pid] = 1
    elif name == b"hiddencat":
        hidden_cat.add(pid)

# 3. redirects = synonyms
target = array("I", bytes(4 * (maxid + 1)))
synonyms = array("I", bytes(4 * (maxid + 1)))
for src, ns, title in rows("redirect", ["rd_from", "rd_namespace", "rd_title"]):
    src = int(src)
    if ns == b"0" and src <= maxid and is_redirect[src]:
        t = title2id.get(title, 0)
        if t and is_article[t]:
            target[src] = t
            synonyms[t] += 1

# 4. link targets -> page ids
lt = {}
cat_lt = {}
for lid, ns, title in rows("linktarget", ["lt_id", "lt_namespace", "lt_title"]):
    if ns == b"0":
        p = title2id.get(title, 0)
        if p and is_redirect[p]:
            p = target[p]
        if p:
            lt[int(lid)] = p
    elif ns == b"14":
        c = cat2id.get(title)
        if c:
            cat_lt[int(lid)] = c

# 5. links between articles
outd = array("I", bytes(4 * (maxid + 1)))
ind = array("I", bytes(4 * (maxid + 1)))
links_total = links_good = 0
for src, ns, tid in rows("pagelinks", ["pl_from", "pl_from_namespace", "pl_target_id"]):
    if ns != b"0":
        continue
    src = int(src)
    if src > maxid or not is_article[src]:
        continue
    links_total += 1
    p = lt.get(int(tid), 0)
    if p and p != src:
        links_good += 1
        outd[src] += 1
        ind[p] += 1

# 6. categories as areas
ccols = columns("categorylinks")
cats = array("I", bytes(4 * (maxid + 1)))
used_cats = set()
by_title = "cl_to" in ccols
for src, typ, c in rows("categorylinks", ["cl_from", "cl_type", "cl_to" if by_title else "cl_target_id"]):
    if typ != b"page":
        continue
    src = int(src)
    cid = cat2id.get(c) if by_title else cat_lt.get(int(c))
    if src <= maxid and is_article[src] and cid and cid not in hidden_cat:
        cats[src] += 1
        used_cats.add(cid)

# 7. what is a knowledge and what is not
arts = [p for p in range(maxid + 1) if is_article[p]]
dec = lambda b: b.decode("utf-8", "replace").replace("_", " ")
kind = {"неоднозначность": 0, "список": 0, "год или дата": 0, "короткая заготовка (< 2 КБ)": 0, "остальное": 0}
rest = []
date_rx = re.compile(r"^(\d+( год)?( до н\. э\.)?|\d+ (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)|\d+-е( годы)?.*|[IVXLC]+ век.*)$")
for p in arts:
    t = dec(id2title[p])
    if disambig[p]:
        kind["неоднозначность"] += 1
    elif t.startswith("Список ") or t.startswith("Списки "):
        kind["список"] += 1
    elif date_rx.match(t):
        kind["год или дата"] += 1
    elif length[p] < 2000:
        kind["короткая заготовка (< 2 КБ)"] += 1
    else:
        kind["остальное"] += 1
        rest.append(p)


def quant(a, ids):
    v = sorted(a[p] for p in ids)
    n = len(v)
    return {"медиана": v[n // 2], "90%": v[n * 9 // 10], "99%": v[n * 99 // 100], "максимум": v[-1], "среднее": round(sum(v) / n, 1)}


random.seed(4)
top = sorted(rest, key=lambda p: -ind[p])[:15]
res = {
    "секунд на разбор": TIMES, "страниц-статей": n_articles, "перенаправлений": n_redirects, "категорий всего": len(cat2id),
    "с идентификатором Wikidata": sum(has_qid[p] for p in arts), "что это за статьи": kind,
    "знаний после отсева": len(rest), "из них с Wikidata": sum(has_qid[p] for p in rest),
    "синонимов на знание": quant(synonyms, rest), "знаний без синонимов": sum(synonyms[p] == 0 for p in rest),
    "ссылок из статей всего": links_total, "ссылок на существующие статьи": links_good,
    "исходящих связей на знание": quant(outd, rest), "входящих связей на знание": quant(ind, rest),
    "знаний с 100+ входящих": sum(ind[p] >= 100 for p in rest), "знаний с 1000+ входящих": sum(ind[p] >= 1000 for p in rest),
    "знаний без входящих": sum(ind[p] == 0 for p in rest),
    "категорий используется (без скрытых)": len(used_cats), "категорий на знание": quant(cats, rest), "знаний без категорий": sum(cats[p] == 0 for p in rest),
    "самые связанные": [[dec(id2title[p]), ind[p]] for p in top],
    "случайные знания": [[dec(id2title[p]), length[p], ind[p]] for p in random.sample(rest, 40)],
}
json.dump(res, open(os.path.join(HERE, "result_dumps.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps(res, ensure_ascii=False, indent=1))
