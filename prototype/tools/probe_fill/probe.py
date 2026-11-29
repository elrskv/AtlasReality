"""Проба 004: можно ли быстро и без ИИ получить каркас знаний из Википедии и Wikidata.

Берёт одну область (физика, списки «важнейших статей» уровней 4 и 5), строит: знания с вложенностью,
паспорта Wikidata с русскими названиями, сырые связи по ссылкам между статьями.

Запуск: python prototype/tools/probe_fill/probe.py <папка для кэша>
Пишет result.json рядом с собой. Ответы сети кэшируются, повторный запуск сеть почти не трогает.
"""
import hashlib, json, os, re, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = sys.argv[1]
os.makedirs(CACHE, exist_ok=True)
UA = {"User-Agent": "KnowledgeGraphProbe/0.1 (one-off research script)"}
STAT = {"requests": 0, "net_seconds": 0.0}


def get(base, pause, **p):
    p.update(format="json", formatversion=2)
    url = base + "?" + urllib.parse.urlencode(p)
    f = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest() + ".json")
    if os.path.exists(f):
        return json.load(open(f, encoding="utf-8"))
    for attempt in range(12):
        try:
            t = time.time()
            d = json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60))
            STAT["requests"] += 1
            STAT["net_seconds"] += time.time() - t
            json.dump(d, open(f, "w", encoding="utf-8"), ensure_ascii=False)
            time.sleep(pause)
            return d
        except Exception as e:  # Wikipedia answers 429 with the number of seconds to wait
            wait = getattr(e, "headers", None) and e.headers.get("retry-after")
            STAT["refused"] = STAT.get("refused", 0) + 1
            time.sleep(int(wait) + 2 if wait and str(wait).isdigit() else 20 * (attempt + 1))
    raise SystemExit("сеть не отвечает: " + url[:200])


def wiki(**p):
    return get("https://en.wikipedia.org/w/api.php", 2.0, **p)


def wikitext(page):
    d = wiki(action="parse", page=page, prop="wikitext", redirects=1)
    return d.get("parse", {}).get("wikitext", "")


def parse_list(text, root):
    """-> [(title, [area path], depth in the nested list)]"""
    out, path = [], [root]
    for line in text.split("\n"):
        h = re.match(r"^(=+)\s*(.*?)\s*=+\s*$", line)
        if h:
            level = len(h.group(1))
            path = path[:max(1, level - 1)] + [h.group(2).strip()]
            continue
        m = re.match(r"^(#+)\s*(.*)$", line)
        if m:
            link = re.search(r"\[\[([^\]|#]+)", re.sub(r"\(\[\[Wikipedia:[^)]*\)", "", m.group(2)))
            if link and ":" not in link.group(1):
                out.append((link.group(1).strip().replace("_", " "), list(path), len(m.group(1))))
    return out


def batches(xs, n):
    xs = list(xs)
    for i in range(0, len(xs), n):
        yield xs[i:i + n]


# 1. The lists: every level-4 page (the surroundings) and the level-5 physics page (the area under test).
L4 = ["People", "History", "Geography", "Arts", "Philosophy and religion", "Everyday life", "Society and social sciences",
      "Biology and health sciences", "Physical sciences", "Technology", "Mathematics"]
universe = {}
for name in L4:
    for title, path, depth in parse_list(wikitext("Wikipedia:Vital articles/Level 4/" + name), name):
        universe.setdefault(title, path)
area = parse_list(wikitext("Wikipedia:Vital articles/Level 5/Physical sciences/Physics"), "Physics")
for title, path, depth in area:
    universe.setdefault(title, path)
area_titles = list(dict.fromkeys(t for t, _, _ in area))
print("физика уровня 5:", len(area_titles), "; всего в списках:", len(universe), flush=True)
_ = ("уровень 4:", len(universe) - len([t for t in area_titles if universe[t][0] == "Physics" and t not in universe]), "; физика уровня 5:", len(area_titles), "; всего:", len(universe))

# 2. Redirects, so that a link written as "Photon (particle)" still lands on "Photon".
canon = {t: t for t in universe}
NEAR = {"Physics", "Physical sciences", "Mathematics", "Technology"}  # redirects are resolved only here: the request limit is tight
for chunk in batches([t for t in universe if universe[t][0] in NEAR], 50):
    cont = {}
    while True:
        d = wiki(action="query", titles="|".join(chunk), prop="redirects", rdlimit="max", rdnamespace=0, **cont)
        for pg in d.get("query", {}).get("pages", []):
            for r in pg.get("redirects", []):
                canon.setdefault(r["title"], pg["title"])
        if "continue" not in d:
            break
        cont = d["continue"]

# 3. Wikidata passports for the area.
qid = {}
for chunk in batches(area_titles, 50):
    d = wiki(action="query", titles="|".join(chunk), prop="pageprops", ppprop="wikibase_item", redirects=1)
    back = {r["to"]: r["from"] for r in d["query"].get("redirects", [])}
    back.update({n["to"]: back.get(n["from"], n["from"]) for n in d["query"].get("normalized", [])})
    for pg in d["query"].get("pages", []):
        q = pg.get("pageprops", {}).get("wikibase_item")
        if q:
            qid[back.get(pg["title"], pg["title"])] = q
passport = {}
for chunk in batches(sorted(set(qid.values())), 50):
    d = get("https://www.wikidata.org/w/api.php", 1.5, action="wbgetentities", ids="|".join(chunk), props="labels|descriptions|aliases|sitelinks|claims", languages="ru|en", sitefilter="ruwiki")
    for q, e in d.get("entities", {}).items():
        claims = e.get("claims", {})
        passport[q] = {"ru": e.get("labels", {}).get("ru", {}).get("value"), "desc": e.get("descriptions", {}).get("ru", {}).get("value"),
                       "aliases": [a["value"] for a in e.get("aliases", {}).get("ru", [])], "ruwiki": "ruwiki" in e.get("sitelinks", {}),
                       "has_type": bool(claims.get("P31") or claims.get("P279")), "claims": sum(len(v) for v in claims.values())}

# 4. Raw links: which other knowledges of the lists each article of the area points to.
links = {t: set() for t in area_titles}
total_raw = 0
for chunk in batches(area_titles, 25):
    cont = {}
    while True:
        d = wiki(action="query", titles="|".join(chunk), prop="links", plnamespace=0, pllimit="max", redirects=1, **cont)
        back = {r["to"]: r["from"] for r in d["query"].get("redirects", [])}
        for pg in d["query"].get("pages", []):
            src = back.get(pg["title"], pg["title"])
            for l in pg.get("links", []):
                total_raw += 1
                to = canon.get(l["title"])
                if to and to != src and src in links:
                    links[src].add(to)
        if "continue" not in d:
            break
        cont = d["continue"]

nodes = []
for t, path, depth in area:
    p = passport.get(qid.get(t, ""), {})
    nodes.append({"en": t, "path": path, "depth": depth, "qid": qid.get(t), "ru": p.get("ru"), "desc": p.get("desc"), "aliases": p.get("aliases", []),
                  "ruwiki": p.get("ruwiki", False), "has_type": p.get("has_type", False), "claims": p.get("claims", 0), "links": sorted(links.get(t, []))})
json.dump({"stat": STAT, "universe": len(universe), "raw_links_seen": total_raw, "nodes": nodes}, open(os.path.join(HERE, "result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("узлов", len(nodes), "; запросов", STAT["requests"], "; секунд сети", round(STAT["net_seconds"]))
