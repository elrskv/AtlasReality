"""Проба 002: насколько Wikidata годится как паспорт узла и источник связей.

Запуск: python prototype/tools/probe_wikidata/probe.py out.json
Для ~100 названий в стиле развилок ИИ ищет узел по русскому названию,
берёт у первого результата свойства из белого списка и подписи их значений.
"""
import json, sys, time, urllib.error, urllib.parse, urllib.request

API = "https://www.wikidata.org/w/api.php"
UA = "atlas-prototype-probe/0.1"
TITLES = {
 "physics": ["Квантовая электродинамика","Позитрон","Опыт Милликена","Принцип Паули","Уравнение Дирака","Эффект Холла","Сверхпроводимость","Второе начало термодинамики","Броуновское движение","Корпускулярно-волновой дуализм","Спин","Бозон Хиггса"],
 "chem": ["Периодическая таблица","Химическая связь","Катализ","Процесс Габера","Окислительно-восстановительные реакции","Электроотрицательность","Изомерия","Полимеризация","Водородная связь","Кислотно-основное равновесие","Закон Авогадро"],
 "life": ["Дыхательная цепь","Клеточное дыхание","Хемиосмотическая теория","Митохондрия","Центральная догма молекулярной биологии","CRISPR","Горизонтальный перенос генов","Эндосимбиотическая теория","Кембрийский взрыв","Нейрон","Потенциал действия","Иммунная система"],
 "cosmos": ["Реликтовое излучение","Тёмная материя","Нуклеосинтез","Чёрная дыра","Закон Хаббла","Нейтронная звезда","Гравитационные волны","Экзопланета","Космическая инфляция","Сверхновая","Парадокс Ферми"],
 "earth": ["Срединно-океанический хребет","Дрейф континентов","Парниковый эффект","Круговорот углерода","Циклы Миланковича","Магнитное поле Земли","Кислородная катастрофа","Массовое вымирание","Эль-Ниньо","Мантийная конвекция","Земля-снежок"],
 "math": ["Теорема Гёделя о неполноте","Группа Ли","Преобразование Фурье","Теорема Байеса","Простые числа","Гипотеза Римана","Теория графов","Число пи","Неевклидова геометрия","Теория информации","Машина Тьюринга"],
 "tech": ["Электронный микроскоп","Паровая машина","Интегральная схема","Лазер","Закон Мура","Двигатель внутреннего сгорания","Печатный станок","Ядерный реактор","Оптоволокно","Обратное распространение ошибки","Литий-ионный аккумулятор"],
 "society": ["Неолитическая революция","Промышленная революция","Разделение труда","Письменность","Шёлковый путь","Зелёная революция","Колумбов обмен","Двойная запись","Демографический переход","Научная революция","Чёрная смерть"],
 "mind": ["Когнитивное искажение","Бритва Оккама","Научный метод","Фальсифицируемость","Тест Тьюринга","Китайская комната","Эффект Даннинга — Крюгера","Рабочая память","Гипотеза Сепира — Уорфа","Теория игр","Дилемма заключённого"],
}
PROPS = {"P31":"это","P279":"разновидность","P361":"часть","P527":"состоит из","P61":"открыл или изобрёл","P575":"время открытия",
         "P138":"назван в честь","P2579":"изучается в","P1269":"аспект","P828":"причина","P1542":"следствие","P366":"применение"}

CACHE_FILE = sys.argv[1] + ".cache"
try:
    CACHE = json.load(open(CACHE_FILE, encoding="utf-8"))
except Exception:
    CACHE = {}

def call(**p):
    p["format"] = "json"
    key = urllib.parse.urlencode(p)
    if key in CACHE:
        return CACHE[key]
    req = urllib.request.Request(API + "?" + key, headers={"User-Agent": UA})
    err = None
    for a in range(6):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                d = json.load(r)
            time.sleep(1.5)  # бережём публичный API
            CACHE[key] = d
            json.dump(CACHE, open(CACHE_FILE, "w", encoding="utf-8"), ensure_ascii=False)
            return d
        except urllib.error.HTTPError as e:
            err = e
            time.sleep(int(e.headers.get("Retry-After") or 0) or 20 * (a + 1))
        except Exception as e:
            err = e
            time.sleep(5 * (a + 1))
    raise err

def entities(ids, props):
    out = {}
    for i in range(0, len(ids), 50):
        d = call(action="wbgetentities", ids="|".join(ids[i:i+50]), props=props, languages="ru|en", sitefilter="ruwiki")
        out.update(d.get("entities", {}))
    return out

rows = []
for dom, titles in TITLES.items():
    for t in titles:
        d = call(action="wbsearchentities", search=t, language="ru", uselang="ru", type="item", limit=5)
        hits = [{"id": h["id"], "label": h.get("label", ""), "desc": h.get("description", ""),
                 "match": h.get("match", {}).get("type", ""), "mtext": h.get("match", {}).get("text", "")} for h in d.get("search", [])]
        rows.append({"title": t, "domain": dom, "hits": hits})
        print(t, "->", hits[0]["id"] if hits else "НЕТ", file=sys.stderr)

ents = entities([r["hits"][0]["id"] for r in rows if r["hits"]], "labels|descriptions|claims|sitelinks")
targets = set()
for r in rows:
    if not r["hits"]:
        continue
    e = ents[r["hits"][0]["id"]]
    r["ruwiki"] = (e.get("sitelinks", {}).get("ruwiki") or {}).get("title")
    r["claims_total"] = sum(len(v) for v in e.get("claims", {}).values())
    links = []
    for pid, name in PROPS.items():
        for c in e.get("claims", {}).get(pid, []):
            if c.get("rank") == "deprecated":
                continue
            dv = (c.get("mainsnak", {}).get("datavalue") or {})
            v = dv.get("value")
            ref = bool(c.get("references"))
            if dv.get("type") == "wikibase-entityid":
                links.append({"p": pid, "rel": name, "q": v["id"], "ref": ref}); targets.add(v["id"])
            elif dv.get("type") == "time":
                links.append({"p": pid, "rel": name, "val": v["time"][1:5], "ref": ref})
    r["links"] = links
lab = entities(sorted(targets), "labels")
for r in rows:
    for l in r.get("links", []):
        if "q" in l:
            ls = lab.get(l["q"], {}).get("labels", {})
            l["val"] = (ls.get("ru") or ls.get("en") or {}).get("value", "")
            l["ru"] = "ru" in ls
json.dump(rows, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
