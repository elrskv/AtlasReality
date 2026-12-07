"""Проба 006: что получилось из разбора текстов и насколько ссылки из текста чище сырых.

Читает результат parse.py и файл переходов читателей. Считает: знания после того же отсева, что в пробе 004,
синонимы, категории, первый абзац, ссылки по местам в статье, сверку ссылок с переходами читателей.

Запуск: python -I prototype/tools/probe_text/analyze.py <папка с результатом parse.py> <clickstream-ruwiki-*.tsv.gz>
Пишет result.json рядом с собой.
"""
import gzip, json, os, random, re, sys, time
from array import array
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, CLICKS = sys.argv[1], sys.argv[2]
sys.stdout.reconfigure(encoding="utf-8")
T0 = time.time()
RANK = {"R": 1, "T": 2, "X": 3, "B": 4, "L": 5}
NAMES = {1: "в сноске", 2: "в шаблоне", 3: "в справочном разделе", 4: "в основном тексте", 5: "во вводной части"}
LEVELS = [("все ссылки из текста", 1), ("без сносок", 2), ("без сносок и шаблонов", 3), ("вводная и основной текст", 4), ("только вводная часть", 5)]
EXAMPLES = ["Энтропия", "Фотосинтез", "Чёрная дыра", "Инфляция", "Теорема Пифагора", "Лингвистика", "Пушкин, Александр Сергеевич", "Байкал"]
DATE_RX = re.compile(r"^(\d+( год)?( до н\. э\.)?|\d+ (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)|\d+-е( годы)?.*|[IVXLC]+ век.*)$")


def path(name):
    return os.path.join(SRC, name)


def log(msg):
    print("%5.0f с  %s" % (time.time() - T0, msg), flush=True)


def quant(v):
    v = sorted(v)
    n = len(v)
    return {"медиана": v[n // 2], "90%": v[n * 9 // 10], "99%": v[n * 99 // 100], "максимум": v[-1], "среднее": round(sum(v) / n, 1)}


# 1. статьи
t2i, title, kinds, know, lead_len, maxid = {}, {}, Counter(), [], {}, 0
for line in open(path("pages.tsv"), encoding="utf-8"):
    p = line.rstrip("\n").split("\t")
    pid, t = int(p[0]), p[1]
    maxid = max(maxid, pid)
    t2i[t] = pid
    title[pid] = t
    if p[3] == "D":
        kinds["неоднозначность"] += 1
    elif t.startswith("Список ") or t.startswith("Списки "):
        kinds["список"] += 1
    elif DATE_RX.match(t):
        kinds["год или дата"] += 1
    elif int(p[2]) < 2000:
        kinds["короткая заготовка (< 2 КБ)"] += 1
    else:
        kinds["остальное"] += 1
        know.append(pid)
        lead_len[pid] = int(p[9])
n_articles = len(title)
is_know = bytearray(maxid + 1)
for p in know:
    is_know[p] = 1
log("статей %d, знаний %d" % (n_articles, len(know)))

# 2. перенаправления = синонимы
raw = [line.rstrip("\n").split("\t") for line in open(path("redirects.tsv"), encoding="utf-8")]
r_title = {r[1]: r[2] for r in raw}
syn, redirects_ok = Counter(), 0
for r in raw:
    target = r[2].split("#", 1)[0]
    tid = t2i.get(target)
    if tid is None and target in r_title:  # двойное перенаправление
        tid = t2i.get(r_title[target].split("#", 1)[0])
    if tid is not None:
        redirects_ok += 1
        syn[tid] += 1
        t2i.setdefault(r[1], tid)
n_redirects = len(raw)
del raw, r_title
log("перенаправлений %d, из них на статьи %d" % (n_redirects, redirects_ok))

# 3. переходы читателей
clicks, out_clicks, click_rows = {}, Counter(), Counter()
with gzip.open(CLICKS, "rt", encoding="utf-8") as f:
    for line in f:
        prev, curr, typ, n = line.rstrip("\n").split("\t")
        click_rows[typ] += 1
        if typ != "link":
            continue
        a, b = t2i.get(prev.replace("_", " ")), t2i.get(curr.replace("_", " "))
        if a is None or b is None or a == b:
            click_rows["link: статья не найдена"] += 1
            continue
        n = int(n)
        key = (a << 32) | b
        clicks[key] = clicks.get(key, 0) + n
        out_clicks[a] += n
busy = {a for a, n in out_clicks.items() if n >= 1000}
log("пар с переходами %d, статей с 1000+ переходов по ссылкам %d" % (len(clicks), len(busy)))

# 4. ссылки
ind = [None] + [array("I", bytes(4 * (maxid + 1))) for _ in range(5)]
outd = [None] + [array("H", bytes(2 * (maxid + 1))) for _ in range(5)]
unresolved, pairs, pairs_clicked, clicks_sum = Counter(), Counter(), Counter(), Counter()
busy_pairs, busy_clicked = Counter(), Counter()
found = set()
ex_ids = {t2i[t]: t for t in EXAMPLES if t in t2i}
ex_links = {}
for line in open(path("links.tsv"), encoding="utf-8"):
    parts = line.rstrip("\n").split("\t")
    src = int(parts[0])
    best = {}
    for x in parts[1:]:
        tid = t2i.get(x[1:])
        if tid is None:
            unresolved[x[0]] += 1
        elif tid != src:
            r = RANK[x[0]]
            if r > best.get(tid, 0):
                best[tid] = r
    is_busy = src in busy
    base = src << 32
    for tid, r in best.items():
        pairs[r] += 1
        ind[r][tid] += 1
        if outd[r][src] < 65535:
            outd[r][src] += 1
        n = clicks.get(base | tid)
        if n:
            pairs_clicked[r] += 1
            clicks_sum[r] += n
            found.add(base | tid)
        if is_busy:
            busy_pairs[r] += 1
            if n:
                busy_clicked[r] += 1
    if src in ex_ids:
        ex_links[src] = best
log("ссылок на статьи %d" % sum(pairs.values()))


def cum(arrs, p, lo):
    return sum(arrs[r][p] for r in range(lo, 6))


by_level = {}
for name, lo in LEVELS:
    o = [cum(outd, p, lo) for p in know]
    i = [cum(ind, p, lo) for p in know]
    top = sorted(know, key=lambda p: -cum(ind, p, lo))[:15]
    n_pairs = sum(pairs[r] for r in range(lo, 6))
    n_clicked = sum(pairs_clicked[r] for r in range(lo, 6))
    bp, bc = sum(busy_pairs[r] for r in range(lo, 6)), sum(busy_clicked[r] for r in range(lo, 6))
    by_level[name] = {
        "ссылок на статьи": n_pairs,
        "исходящих на знание": quant(o), "входящих на знание": quant(i),
        "знаний с 100+ входящих": sum(x >= 100 for x in i), "знаний с 1000+ входящих": sum(x >= 1000 for x in i),
        "знаний без входящих": sum(x == 0 for x in i), "знаний без исходящих": sum(x == 0 for x in o),
        "самые связанные": [[title[p], cum(ind, p, lo)] for p in top],
        "пар с переходами читателей": n_clicked,
        "доля переходов читателей, которую покрывает уровень, %": round(100 * sum(clicks_sum[r] for r in range(lo, 6)) / sum(clicks.values()), 1),
        "у читаемых статей: доля ссылок, по которым ходят, %": round(100 * bc / bp, 1) if bp else None,
    }
    log(name)

total_clicks = sum(clicks.values())
by_place = {NAMES[r]: {
    "ссылок на статьи": pairs[r], "ссылок не на статьи (нет такой статьи)": unresolved[{v: k for k, v in RANK.items()}[r]],
    "из них с переходами читателей": pairs_clicked[r], "переходов по ним": clicks_sum[r],
    "доля всех переходов, %": round(100 * clicks_sum[r] / total_clicks, 1),
    "у читаемых статей: доля ссылок, по которым ходят, %": round(100 * busy_clicked[r] / busy_pairs[r], 1) if busy_pairs[r] else None,
} for r in range(5, 0, -1)}
missing = [(n, k) for k, n in clicks.items() if k not in found]
missing.sort(reverse=True)
by_place["в тексте нет (ссылка из шаблона или навигации)"] = {
    "пар с переходами": len(missing), "переходов по ним": sum(n for n, _ in missing),
    "доля всех переходов, %": round(100 * sum(n for n, _ in missing) / total_clicks, 1),
    "самые частые": [[title[k >> 32], title[k & 0xFFFFFFFF], n] for n, k in missing[:25]],
}

# 5. примеры: куда ходят читатели и где стоит ссылка
examples = {}
for src, t in ex_ids.items():
    best = ex_links.get(src, {})
    dests = sorted(((n, k & 0xFFFFFFFF) for k, n in clicks.items() if k >> 32 == src), reverse=True)
    examples[t] = {
        "ссылок по местам": {NAMES[r]: sum(1 for v in best.values() if v == r) for r in range(5, 0, -1)},
        "куда ходят читатели": [[title[d], n, NAMES.get(best.get(d), "в тексте нет")] for n, d in dests[:12]],
        "вводная часть": [title[d] for d, r in best.items() if r == 5][:40],
    }

# 6. категории и первый абзац
cat_n, cats_used = {}, set()
for line in open(path("cats.tsv"), encoding="utf-8"):
    parts = line.rstrip("\n").split("\t")
    pid = int(parts[0])
    if is_know[pid]:
        cat_n[pid] = len(parts) - 1
        cats_used.update(parts[1:])
ll = [lead_len[p] for p in know]
random.seed(6)
sample = set(random.sample(know, 40))
leads = {}
for line in open(path("leads.tsv"), encoding="utf-8"):
    pid, lead = line.rstrip("\n").split("\t", 1)
    if int(pid) in sample:
        leads[title[int(pid)]] = lead[:300]

res = {
    "секунд на подсчёт": round(time.time() - T0),
    "статей": n_articles, "перенаправлений": n_redirects, "перенаправлений на статьи": redirects_ok,
    "что это за статьи": dict(kinds), "знаний после отсева": len(know),
    "синонимов на знание": quant([syn[p] for p in know]), "знаний без синонимов": sum(syn[p] == 0 for p in know),
    "категорий в тексте на знание": quant([cat_n.get(p, 0) for p in know]), "знаний без категорий в тексте": sum(p not in cat_n for p in know),
    "разных категорий": len(cats_used),
    "первый абзац: длина в знаках": quant(ll), "знаний без первого абзаца": sum(x == 0 for x in ll), "первый абзац короче 60 знаков": sum(0 < x < 60 for x in ll),
    "строки файла переходов": dict(click_rows), "пар статья-статья с переходами": len(clicks), "переходов по ссылкам всего": total_clicks,
    "статей, из которых есть переходы": len(out_clicks), "из них знаний": sum(is_know[a] for a in out_clicks),
    "знаний, на которые есть переходы": len({k & 0xFFFFFFFF for k in clicks if is_know[k & 0xFFFFFFFF]}),
    "статей с 1000+ переходов в месяц": len(busy),
    "ссылки по уровням чистки": by_level, "ссылки по месту в статье": by_place,
    "примеры": examples, "случайные первые абзацы": leads,
}
json.dump(res, open(os.path.join(HERE, "result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(json.dumps(res, ensure_ascii=False, indent=1))
