"""Проба 008, шаг 1: файлы загрузки черновика в PostgreSQL.

Читает результат parse.py (проба 006) и файл переходов читателей. Пишет три файла в формате COPY (text):
knowledge.tsv, names.tsv, candidates.tsv — и prepare_stats.json. Базы не требует.

Запуск: python -I prototype/tools/probe_pg/prepare.py <папка parse.py> <clickstream-ruwiki-*.tsv.gz> <папка результата>
Копию счётчиков пишет рядом с собой в prepare_result.json.
"""
import gzip, json, os, re, sys, time
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, CLICKS, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
sys.stdout.reconfigure(encoding="utf-8")
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
DATE_RX = re.compile(r"^(\d+( год)?( до н\. э\.)?|\d+ (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)|\d+-е( годы)?.*|[IVXLC]+ век.*)$")
# Род записи: 0 знание, 1 страница значений, 2 список, 3 год или дата, 4 короткая заготовка
SORTS = ["знание", "страница значений", "список", "год или дата", "короткая заготовка (< 2 КБ)"]
PLACE = {"L": 1, "T": 2, "B": 3}  # вводная часть, карточка или шаблон, основной текст
PLACE_NAMES = {1: "вводная часть", 2: "карточка или шаблон", 3: "основной текст"}
BEST = {"L": 3, "B": 2, "T": 1}
ESC = str.maketrans({"\\": "\\\\", "\t": "\\t", "\n": "\\n", "\r": "\\r", "\0": ""})
stats = {}


def src(name):
    return os.path.join(SRC, name)


def out(name):
    return open(os.path.join(OUT, name), "w", encoding="utf-8", newline="\n", buffering=1 << 24)


def log(msg):
    print("%5.0f с  %s" % (time.time() - T0, msg), flush=True)


def norm(s):
    return s.lower().replace("ё", "е")


# 1. статьи: свой номер по порядку, род записи
t2k, wiki, titles, sizes, sort_of = {}, [0], [""], [0], bytearray(1)
kinds = Counter()
for line in open(src("pages.tsv"), encoding="utf-8"):
    p = line.rstrip("\n").split("\t")
    t = p[1]
    if p[3] == "D":
        s = 1
    elif t.startswith("Список ") or t.startswith("Списки "):
        s = 2
    elif DATE_RX.match(t):
        s = 3
    elif int(p[2]) < 2000:
        s = 4
    else:
        s = 0
    kinds[SORTS[s]] += 1
    t2k[t] = len(wiki)
    wiki.append(int(p[0]))
    titles.append(t)
    sizes.append(int(p[2]))
    sort_of.append(s)
n = len(wiki) - 1
w2k = {w: k for k, w in enumerate(wiki) if k}
stats["записей"] = n
stats["по роду"] = dict(kinds)
log("записей %d" % n)

# 2. первый абзац
leads = {}
for line in open(src("leads.tsv"), encoding="utf-8"):
    pid, _, text = line.rstrip("\n").partition("\t")
    k = w2k.get(int(pid))
    if k and text:
        leads[k] = text
with out("knowledge.tsv") as f:
    for k in range(1, n + 1):
        lead = leads.get(k)
        f.write("%d\t%d\t%s\t%d\t%d\t%s\n" % (k, wiki[k], titles[k].translate(ESC), sort_of[k], sizes[k], lead.translate(ESC) if lead else "\\N"))
stats["с первым абзацем"] = len(leads)
del leads, sizes
log("knowledge.tsv записан")

# 3. названия: название статьи и перенаправления
raw = [line.rstrip("\n").split("\t") for line in open(src("redirects.tsv"), encoding="utf-8")]
r_title = {r[1]: r[2] for r in raw}
names = Counter()
norm_owner = {}  # нормализованное название -> номер знания, или 0, если знаний несколько
with out("names.tsv") as f:
    for k in range(1, n + 1):
        t = titles[k]
        nt = norm(t)
        f.write("%d\t%s\t%s\tt\t1\n" % (k, t.translate(ESC), nt.translate(ESC)))
        norm_owner[nt] = k if norm_owner.get(nt, k) == k else 0
    names["основных"] = n
    for r in raw:
        name, target = r[1], r[2]
        base = target.split("#", 1)[0]
        k = t2k.get(base)
        if k is None and base in r_title:  # двойное перенаправление
            k = t2k.get(r_title[base].split("#", 1)[0])
        if k is None:
            names["перенаправление не на статью"] += 1
            continue
        if name in t2k:
            names["перенаправление совпало с названием статьи"] += 1
            continue
        if "#" in target:
            names["перенаправлений на раздел статьи"] += 1
        nt = norm(name)
        f.write("%d\t%s\t%s\tf\t2\n" % (k, name.translate(ESC), nt.translate(ESC)))
        names["перенаправлений"] += 1
        norm_owner[nt] = k if norm_owner.get(nt, k) == k else 0
for r in raw:  # перенаправления тоже разрешают ссылки и переходы
    base = r[2].split("#", 1)[0]
    k = t2k.get(base)
    if k is None and base in r_title:
        k = t2k.get(r_title[base].split("#", 1)[0])
    if k is not None:
        t2k.setdefault(r[1], k)
names["всего строк"] = names["основных"] + names["перенаправлений"]
names["разных названий без учёта регистра и ё"] = len(norm_owner)
names["из них ведут к нескольким записям"] = sum(1 for v in norm_owner.values() if v == 0)
stats["названия"] = dict(names)
del raw, r_title, norm_owner
log("names.tsv записан, строк %d" % names["всего строк"])

# 4. переходы читателей
clicks, click_rows = {}, Counter()
with gzip.open(CLICKS, "rt", encoding="utf-8") as f:
    for line in f:
        prev, curr, typ, cnt = line.rstrip("\n").split("\t")
        if typ != "link":
            continue
        a, b = t2k.get(prev.replace("_", " ")), t2k.get(curr.replace("_", " "))
        if a is None or b is None or a == b:
            click_rows["статья не найдена"] += 1
            continue
        key = (a << 32) | b
        clicks[key] = clicks.get(key, 0) + int(cnt)
click_rows["пар с переходами"] = len(clicks)
log("пар с переходами %d" % len(clicks))

# 5. кандидаты в связи: ссылки из текста между знаниями, без сносок и справочных разделов
c = Counter()
by_place, with_clicks, clicks_sum = Counter(), 0, 0
outdeg = bytearray(n + 1)  # до 255, только чтобы посчитать знания без кандидатов
with out("candidates.tsv") as f:
    for line in open(src("links.tsv"), encoding="utf-8"):
        parts = line.rstrip("\n").split("\t")
        a = w2k.get(int(parts[0]))
        if a is None or sort_of[a] != 0:
            c["ссылок из записей, которые не знания"] += len(parts) - 1
            continue
        best = {}
        for x in parts[1:]:
            cls = x[0]
            if cls not in BEST:
                c["в сноске или справочном разделе"] += 1
                continue
            b = t2k.get(x[1:])
            if b is None:
                c["цель не найдена"] += 1
            elif b == a:
                c["ссылка на себя"] += 1
            elif sort_of[b] != 0:
                c["цель — " + SORTS[sort_of[b]]] += 1
            elif BEST[cls] > BEST.get(best.get(b), 0):
                best[b] = cls
        base = a << 32
        rows = []
        for b, cls in best.items():
            cnt = clicks.get(base | b)
            by_place[PLACE[cls]] += 1
            if cnt:
                with_clicks += 1
                clicks_sum += cnt
                rows.append("%d\t%d\t%d\t%d\n" % (a, b, PLACE[cls], cnt))
            else:
                rows.append("%d\t%d\t%d\t\\N\n" % (a, b, PLACE[cls]))
        f.write("".join(rows))
        outdeg[a] = min(255, len(best))
total = sum(by_place.values())
n_know = kinds["знание"]
stats["кандидаты"] = {
    "строк": total,
    "по месту": {PLACE_NAMES[p]: v for p, v in sorted(by_place.items())},
    "с переходами читателей": with_clicks,
    "переходов по ним": clicks_sum,
    "знаний без единого кандидата": n_know - sum(1 for k in range(1, n + 1) if outdeg[k]),
    "отброшено": dict(c),
}
stats["переходы"] = dict(click_rows)
log("candidates.tsv записан, строк %d" % total)

stats["размер файлов, байт"] = {x: os.path.getsize(os.path.join(OUT, x)) for x in ("knowledge.tsv", "names.tsv", "candidates.tsv")}
stats["секунд"] = round(time.time() - T0)
for target in (os.path.join(OUT, "prepare_stats.json"), os.path.join(HERE, "prepare_result.json")):
    with open(target, "w", encoding="utf-8") as f:
        json.dump(stats, f, ensure_ascii=False, indent=1)
print(json.dumps(stats, ensure_ascii=False, indent=1))
