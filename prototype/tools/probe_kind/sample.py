"""Проба 005, шаг 1: случайная выборка знаний из выгрузки русской Википедии.

Отбор тот же, что в пробе 004: статья, не перенаправление, не неоднозначность, не список,
не год или дата, длиннее 2 КБ, есть идентификатор Wikidata.

Запуск: python prototype/tools/probe_kind/sample.py <папка с ruwiki-latest-*.sql.gz> <сколько> <куда.tsv>
"""
import gzip, os, random, re, sys, time

SRC, N, OUT = sys.argv[1], int(sys.argv[2]), sys.argv[3]
STR = rb"'((?:[^'\\]|\\.)*)'"


def rows(table, want):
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
            if rx is not None:
                for r in rx.finditer(line):
                    g = r.groups()
                    yield tuple(g[i] for i in idx)
    print(table, round(time.time() - t0), "с", flush=True)


def unesc(b):
    return re.sub(rb"\\(.)", rb"\1", b).decode("utf-8", "replace")


date_rx = re.compile(r"^(\d+( год)?( до н\. э\.)?|\d+ (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)|\d+-е( годы)?.*|[IVXLC]+ век.*)$")
arts = {}
for pid, ns, title, redir, ln in rows("page", ["page_id", "page_namespace", "page_title", "page_is_redirect", "page_len"]):
    if ns == b"0" and redir == b"0" and int(ln) >= 2000:
        t = unesc(title).replace("_", " ")
        if not (t.startswith("Список ") or t.startswith("Списки ") or date_rx.match(t)):
            arts[int(pid)] = t

qid, bad = {}, set()
for pid, name, val in rows("page_props", ["pp_page", "pp_propname", "pp_value"]):
    pid = int(pid)
    if pid in arts:
        if name == b"wikibase_item":
            qid[pid] = val.decode()
        elif name == b"disambiguation":
            bad.add(pid)

pool = sorted(p for p in qid if p not in bad)
print("знаний с идентификатором:", len(pool))
random.seed(5)
with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    for p in random.sample(pool, N):
        f.write("%s\t%d\t%s\n" % (qid[p], p, arts[p]))
