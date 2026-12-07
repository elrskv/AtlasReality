"""Проба 005, шаг 2: паспорт и вид из Wikidata по 50 идентификаторов за запрос.

Берёт русские название, описание, синонимы и значения свойств «это частный случай» (P31)
и «подкласс» (P279). Сохраняет только их, по строке на знание. Умеет продолжать с места остановки.

Запуск: python prototype/tools/probe_kind/fetch.py <список.tsv, первый столбец Q…> <куда.jsonl>
"""
import json, os, sys, time, urllib.error, urllib.parse, urllib.request

SRC, OUT = sys.argv[1], sys.argv[2]
API = "https://www.wikidata.org/w/api.php"
UA = "KnowledgeGraphProbe/0.1 (one-off research sample)"
PAUSE = 1.0

ids = [l.split("\t")[0].strip() for l in open(SRC, encoding="utf-8") if l.strip()]
done = set()
if os.path.exists(OUT):
    for l in open(OUT, encoding="utf-8"):
        done.add(json.loads(l)["id"])
todo = [q for q in dict.fromkeys(ids) if q not in done]
print("нужно:", len(todo), "уже есть:", len(done), flush=True)


def claim_ids(e, prop):
    out = []
    for c in e.get("claims", {}).get(prop, []):
        if c.get("rank") == "deprecated":
            continue
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        if isinstance(v, dict) and "id" in v:
            out.append(v["id"])
    return out


t0, calls, waits = time.time(), 0, 0
with open(OUT, "a", encoding="utf-8", newline="\n") as f:
    for i in range(0, len(todo), 50):
        batch = todo[i:i + 50]
        q = urllib.parse.urlencode({"action": "wbgetentities", "ids": "|".join(batch), "props": "labels|descriptions|aliases|claims", "languages": "ru", "format": "json", "maxlag": "5"})
        while True:
            try:
                req = urllib.request.Request(API + "?" + q, headers={"User-Agent": UA, "Accept-Encoding": "identity"})
                data = json.load(urllib.request.urlopen(req, timeout=120))
                if "error" in data:
                    if data["error"].get("code") == "maxlag":
                        waits += 1
                        time.sleep(5)
                        continue
                    raise RuntimeError(data["error"])
                break
            except urllib.error.HTTPError as e:
                waits += 1
                pause = int(e.headers.get("Retry-After", "30"))
                print("отказ", e.code, "пауза", pause, flush=True)
                time.sleep(pause)
        calls += 1
        for qid in batch:
            e = data["entities"].get(qid, {})
            rec = {"id": qid, "to": e.get("id", qid), "missing": "missing" in e,
                   "label": e.get("labels", {}).get("ru", {}).get("value"),
                   "desc": e.get("descriptions", {}).get("ru", {}).get("value"),
                   "aliases": [a["value"] for a in e.get("aliases", {}).get("ru", [])],
                   "p31": claim_ids(e, "P31"), "p279": claim_ids(e, "P279")}
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        f.flush()
        if calls % 20 == 0:
            print(calls, "запросов,", round(time.time() - t0), "с", flush=True)
        time.sleep(PAUSE)
print("готово:", calls, "запросов,", round(time.time() - t0), "с, ожиданий:", waits, flush=True)
