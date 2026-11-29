"""Собирает стартовый каркас прототипа из Wikidata.

Запуск: python prototype/tools/fetch_seed.py > prototype/seed.json
Для каждого стартового понятия ищет узел Wikidata по русскому названию,
берёт описание, ссылку на русскую Википедию и несколько «сухих» связей.
"""
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://www.wikidata.org/w/api.php"
UA = "atlas-prototype-seed/0.1"

# (поисковый запрос, область)
STARTS = [
    ("электрон", "physics"),
    ("электричество", "physics"),
    ("энергия", "physics"),
    ("энтропия", "physics"),
    ("теорема Нётер", "math"),
    ("ДНК", "life"),
    ("фотосинтез", "life"),
    ("естественный отбор", "life"),
    ("Большой взрыв", "cosmos"),
    ("тектоника плит", "earth"),
    ("транзистор", "tech"),
    ("сельское хозяйство", "society"),
]

# свойства Wikidata, которые показываем как факты
PROPS = {
    "P31": "это",
    "P279": "разновидность",
    "P361": "часть",
    "P527": "состоит из",
    "P61": "открыл или изобрёл",
    "P575": "время открытия",
    "P138": "назван в честь",
    "P2579": "изучается в",
    "P1269": "аспект",
    "P828": "причина",
    "P1542": "следствие",
    "P366": "применение",
}


def call(**params):
    params["format"] = "json"
    url = API + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
            time.sleep(1.5)  # бережём публичный API
            return data
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 4:
                raise
            wait = int(e.headers.get("Retry-After") or 0) or 10 * (attempt + 1)
            print("Wikidata просит подождать", wait, "с", file=sys.stderr)
            time.sleep(min(wait, 60))


def main():
    picked = []
    for term, domain in STARTS:
        hits = call(action="wbsearchentities", search=term, language="ru",
                    uselang="ru", limit=1)["search"]
        if not hits:
            print("нет в Wikidata:", term, file=sys.stderr)
            continue
        picked.append((hits[0]["id"], domain))

    ids = [q for q, _ in picked]
    ents = call(action="wbgetentities", ids="|".join(ids), languages="ru",
                props="labels|descriptions|claims|sitelinks",
                sitefilter="ruwiki")["entities"]

    targets = set()
    for q in ids:
        for p in PROPS:
            for s in ents[q].get("claims", {}).get(p, []):
                v = s["mainsnak"].get("datavalue", {}).get("value")
                if isinstance(v, dict) and "id" in v:
                    targets.add(v["id"])
    labels = {}
    targets = sorted(targets)
    for i in range(0, len(targets), 50):
        chunk = call(action="wbgetentities", ids="|".join(targets[i:i + 50]),
                     languages="ru", props="labels")["entities"]
        for q, e in chunk.items():
            lab = e.get("labels", {}).get("ru", {}).get("value")
            if lab:
                labels[q] = lab

    out = []
    for q, domain in picked:
        e = ents[q]
        facts = []
        for p, name in PROPS.items():
            vals, sourced = [], False
            for s in e.get("claims", {}).get(p, []):
                if s.get("rank") == "deprecated":
                    continue
                v = s["mainsnak"].get("datavalue", {}).get("value")
                if isinstance(v, dict) and "id" in v:
                    if v["id"] in labels:
                        vals.append(labels[v["id"]])
                elif isinstance(v, dict) and "time" in v:
                    vals.append(v["time"][1:5].lstrip("0") or "0")
                else:
                    continue
                sourced = sourced or bool(s.get("references"))
            vals = list(dict.fromkeys(vals))[:4]
            if vals:
                facts.append({"prop": p, "label": name, "values": vals,
                              "sourced": sourced})
        out.append({
            "qid": q,
            "title": e.get("labels", {}).get("ru", {}).get("value", q),
            "desc": e.get("descriptions", {}).get("ru", {}).get("value", ""),
            "wiki": e.get("sitelinks", {}).get("ruwiki", {}).get("title", ""),
            "domain": domain,
            "facts": facts,
        })
    sys.stdout.reconfigure(encoding="utf-8")
    print("[")
    print(",\n".join(json.dumps(o, ensure_ascii=False) for o in out))
    print("]")


if __name__ == "__main__":
    main()
