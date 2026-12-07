"""Проба 005, шаг 4: классы из P31 и их надклассы (P279) волнами вверх.

Запуск: python prototype/tools/probe_kind/fetch_classes.py <passports.jsonl> <classes.jsonl> <волн>
Для каждого класса сохраняет русское и английское название и список надклассов.
"""
import json, os, sys, time, urllib.error, urllib.parse, urllib.request

SRC, OUT, WAVES = sys.argv[1], sys.argv[2], int(sys.argv[3])
API = "https://www.wikidata.org/w/api.php"
UA = "KnowledgeGraphProbe/0.1 (one-off research sample)"

have = {}
if os.path.exists(OUT):
    for l in open(OUT, encoding="utf-8"):
        r = json.loads(l)
        have[r["id"]] = r
need = set()
for l in open(SRC, encoding="utf-8"):
    r = json.loads(l)
    need.update(r["p31"])
    need.update(r["p279"])
for r in have.values():
    need.update(r["p279"])


def get(batch):
    q = urllib.parse.urlencode({"action": "wbgetentities", "ids": "|".join(batch), "props": "labels|claims", "languages": "ru|en", "format": "json", "maxlag": "5"})
    while True:
        try:
            req = urllib.request.Request(API + "?" + q, headers={"User-Agent": UA})
            data = json.load(urllib.request.urlopen(req, timeout=120))
            if "error" in data:
                if data["error"].get("code") == "maxlag":
                    time.sleep(5)
                    continue
                raise RuntimeError(data["error"])
            return data["entities"]
        except urllib.error.HTTPError as e:
            pause = int(e.headers.get("Retry-After", "30"))
            print("отказ", e.code, "пауза", pause, flush=True)
            time.sleep(pause)


t0, calls = time.time(), 0
with open(OUT, "a", encoding="utf-8", newline="\n") as f:
    for wave in range(WAVES):
        todo = sorted(q for q in need if q not in have)
        print("волна", wave + 1, "классов:", len(todo), flush=True)
        if not todo:
            break
        for i in range(0, len(todo), 50):
            batch = todo[i:i + 50]
            ents = get(batch)
            calls += 1
            for qid in batch:
                e = ents.get(qid, {})
                up = []
                for c in e.get("claims", {}).get("P279", []):
                    v = c.get("mainsnak", {}).get("datavalue", {}).get("value", {})
                    if c.get("rank") != "deprecated" and isinstance(v, dict) and "id" in v:
                        up.append(v["id"])
                lab = e.get("labels", {})
                rec = {"id": qid, "ru": lab.get("ru", {}).get("value"), "en": lab.get("en", {}).get("value"), "p279": up}
                have[qid] = rec
                need.update(up)
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            f.flush()
            time.sleep(1.0)
print("готово: классов", len(have), "запросов", calls, "секунд", round(time.time() - t0), flush=True)
