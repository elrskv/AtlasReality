"""Проба 009: маршрут по вопросу на настоящей базе.

Три шага, каждый — отдельный запуск:
  python -I prototype/tools/probe_route/route.py prompts <папка пробы>   — пишет запросы для ИИ: prompt_a.md, prompt_b1.md
  python -I prototype/tools/probe_route/route.py pool <папка пробы>      — читает answer_b1.json, собирает окрестности, пишет pools.json и prompt_b2.md
  python -I prototype/tools/probe_route/route.py check <папка пробы>     — читает answer_a.json и answer_b2.json, сверяет с базой, пишет result.json рядом с собой

База — контейнер Docker atlas-pg-probe (проба 008), запросы идут через psql внутри контейнера.
"""
import json, math, os, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
MODE, DIR = sys.argv[1], sys.argv[2]
sys.stdout.reconfigure(encoding="utf-8")
if MODE != "report":
    os.makedirs(DIR, exist_ok=True)
DOCKER = shutil.which("docker") or os.path.expandvars(r"%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe")
QUESTIONS = [
    "Почему небо голубое?",
    "Почему мы всегда видим одну и ту же сторону Луны?",
    "Почему деньги со временем обесцениваются?",
    "Почему пала Римская империя?",
    "Как вакцина учит организм защищаться?",
    "Почему музыка в миноре кажется грустной?",
]
POOL = 40          # знаний в окрестности, не считая опорных
HUB = 20000        # больше стольких входящих — узловая статья, в окрестность не берётся
SORTS = ["знание", "страница значений", "список", "год или дата", "короткая заготовка"]
db_ms = []


def path(name):
    return os.path.join(DIR, name)


def load(name):
    with open(path(name), encoding="utf-8") as f:
        return json.load(f)


def save(target, data):
    with open(target, "w", encoding="utf-8", newline="\n") as f:
        if isinstance(data, str):
            f.write(data)
        else:
            json.dump(data, f, ensure_ascii=False, indent=1)


def lit(s):
    return "'" + s.replace("'", "''") + "'"


def norm(s):
    return " ".join(s.replace("_", " ").split()).lower().replace("ё", "е")


def q(sql):
    """Запрос к базе; строки ответа — списки полей. Время пишется в db_ms вместе с запуском psql."""
    t = time.time()
    r = subprocess.run([DOCKER, "exec", "-i", "atlas-pg-probe", "psql", "-U", "postgres", "-d", "atlas_probe", "-AtF", "\t", "-v", "ON_ERROR_STOP=1", "-f", "-"],
                       input=sql.encode("utf-8"), capture_output=True)
    db_ms.append(round((time.time() - t) * 1000))
    if r.returncode:
        sys.exit("psql: " + r.stderr.decode("utf-8", "replace"))
    return [line.split("\t") for line in r.stdout.decode("utf-8").splitlines() if line]


def resolve(names):
    """Название от ИИ -> запись базы. Исходы: найдено, найдено по синониму, неоднозначность, вне реестра."""
    keys = sorted({norm(n) for n in names})
    rows = q("select q.n, k.id, k.title, k.sort from (values %s) q(n) join draft.name nm on nm.norm = q.n join draft.knowledge k on k.id = nm.knowledge_id;"
             % ",".join("(%s)" % lit(k) for k in keys)) if keys else []
    found = {}
    for n, kid, title, sort in rows:
        found.setdefault(n, {})[int(kid)] = (title, int(sort))
    out = {}
    for name in names:
        hits = found.get(norm(name), {})
        know = {k: v for k, v in hits.items() if v[1] == 0}
        exact = [k for k, v in know.items() if norm(v[0]) == norm(name)]
        if len(exact) == 1 or len(know) == 1:
            k = exact[0] if len(exact) == 1 else next(iter(know))
            title = know[k][0]
            out[name] = {"исход": "найдено" if norm(title) == norm(name) else "найдено по синониму", "id": k, "название": title}
        elif len(know) > 1:
            out[name] = {"исход": "неоднозначность", "варианты": [v[0] for v in know.values()]}
        elif hits:
            out[name] = {"исход": "неоднозначность" if any(v[1] == 1 for v in hits.values()) else "не знание",
                         "варианты": ["%s (%s)" % (v[0], SORTS[v[1]]) for v in hits.values()]}
        else:
            out[name] = {"исход": "вне реестра"}
    return out


def links(ids):
    """Прямые ссылки между знаниями набора: {(от, к): место}."""
    if len(ids) < 2:
        return {}
    s = ",".join(str(i) for i in ids)
    return {(int(a), int(b)): int(p) for a, b, p in q("select from_id, to_id, place from draft.candidate where from_id in (%s) and to_id in (%s);" % (s, s))}


def common(a, b):
    return int(q("select count(*) from draft.candidate x join draft.candidate y on y.to_id = x.to_id where x.from_id = %d and y.from_id = %d;" % (a, b))[0][0])


if MODE == "prompts":
    qs = "\n".join("%d. %s" % (i + 1, x) for i, x in enumerate(QUESTIONS))
    save(path("prompt_a.md"), """Ты пишешь ответы для личного атласа знаний. Читатель задаёт вопрос и получает короткий ответ и маршрут — несколько знаний по порядку, пройдя которые он поймёт ответ.

Работай только по памяти: без поиска, без чтения файлов, без других инструментов, кроме записи ответа.

Вопросы:
%s

Для каждого вопроса дай:
- answer — ответ в 2–3 предложениях;
- route — от 4 до 7 знаний по порядку. У каждого: name — название статьи русской Википедии, как ты его помнишь; why — одно предложение, зачем этот шаг в маршруте.

Знание — это понятие, явление, теория, человек, место, событие. Не дата и не список.

Ответ — один JSON без пояснений:
{"questions": [{"q": "текст вопроса", "answer": "...", "route": [{"name": "...", "why": "..."}]}]}
""" % qs)
    save(path("prompt_b1.md"), """Ты помогаешь строить маршруты по личному атласу знаний. На каждый вопрос назови опорные знания — от 2 до 3 статей русской Википедии, которые стоят в самом центре ответа. По ним база подберёт окрестность.

Работай только по памяти: без поиска, без чтения файлов, без других инструментов, кроме записи ответа.

Вопросы:
%s

Ответ — один JSON без пояснений:
{"questions": [{"q": "текст вопроса", "anchors": ["название статьи", "название статьи"]}]}
""" % qs)
    print("записаны prompt_a.md и prompt_b1.md в", DIR)

elif MODE == "pool":
    b1 = load("answer_b1.json")["questions"]
    pools, blocks = [], []
    for n, item in enumerate(b1):
        res = resolve(item["anchors"])
        anchors = [(a, res[a]) for a in item["anchors"]]
        ids = [r["id"] for _, r in anchors if "id" in r]
        rows = []
        if ids:
            a = ",".join(str(i) for i in ids)
            # исходящие ссылки опорных знаний (вводная часть весомее) и знания, которые ссылаются на опорное из своей вводной части
            rows = q("""
with u as (
  select to_id x, from_id a, case place when 1 then 3 when 3 then 2 else 1 end w, coalesce(clicks, 0) cl from draft.candidate where from_id in (%s)
  union all
  select from_id x, to_id a, 2 w, coalesce(clicks, 0) cl from draft.candidate where to_id in (%s) and place = 1
), s as (
  select x, count(distinct a) na, sum(w) w, sum(cl) cl from u where x not in (%s) group by x
), top as (
  select * from s order by na desc, w desc, cl desc limit 300
)
select top.x, k.title, top.na, top.w, top.cl, (select count(*) from draft.candidate c where c.to_id = top.x) from top join draft.knowledge k on k.id = top.x
order by top.na desc, top.w desc, top.cl desc;""" % (a, a, a))
        total = int(q("select count(distinct x) from (select to_id x from draft.candidate where from_id in (%s) union all select from_id from draft.candidate where to_id in (%s) and place = 1) t;" % (a, a))[0][0]) if ids else 0
        picked, hubs = [], []
        for x, title, na, w, cl, indeg in rows:
            if int(indeg) > HUB:
                hubs.append(title)
            elif len(picked) < POOL:
                picked.append({"id": int(x), "название": title, "опорных рядом": int(na), "вес": int(w), "переходов": int(cl), "входящих": int(indeg)})
        names = [r["название"] for _, r in anchors if "id" in r] + [p["название"] for p in picked]
        pools.append({"q": item["q"], "опорные": [{"как назвал ИИ": a, **r} for a, r in anchors], "знаний в окрестности всего": total,
                      "отброшены как узловые": hubs, "окрестность": picked})
        blocks.append("### %d. %s\n\n%s\n" % (n + 1, item["q"], "\n".join("- " + t for t in names)))
        print("%s  опорных %d из %d, в окрестности %d, взято %d, узловых отброшено %d" % (item["q"], len(ids), len(anchors), total, len(picked), len(hubs)))
    save(path("pools.json"), {"вопросы": pools, "запросов к базе": len(db_ms), "мс на запрос вместе с запуском psql": db_ms})
    save(path("prompt_b2.md"), """Ты пишешь ответы для личного атласа знаний. Читатель задаёт вопрос и получает короткий ответ и маршрут — несколько знаний по порядку, пройдя которые он поймёт ответ.

Под каждым вопросом — список знаний, которые база нашла рядом с темой. Маршрут собирай из этого списка: названия переписывай точно, буква в букву. Если в списке нет знания, без которого ответ не понять, можешь добавить не больше одного своего на вопрос и пометить его "own": true.

Работай только по памяти: без поиска, без чтения других файлов, без других инструментов, кроме записи ответа.

Для каждого вопроса дай:
- answer — ответ в 2–3 предложениях;
- route — от 4 до 7 знаний по порядку. У каждого: name — название из списка; why — одно предложение, зачем этот шаг в маршруте; own — true только у добавленного от себя.

Ответ — один JSON без пояснений:
{"questions": [{"q": "текст вопроса", "answer": "...", "route": [{"name": "...", "why": "...", "own": false}]}]}

## Вопросы и списки

%s""" % "\n".join(blocks))

elif MODE == "report":
    # python -I route.py report <файл .md> — маршруты из result.json в виде, удобном для чтения
    res = json.load(open(os.path.join(HERE, "result.json"), encoding="utf-8"))
    out = ["# Проба 009 — маршруты для чтения", "",
           "Приложение к [`009-route-for-a-question.ru.md`](009-route-for-a-question.ru.md). Собрано скриптом из `prototype/tools/probe_route/result.json`.", "",
           "Пометки: **синоним** — ИИ назвал знание иначе, чем статья; **нет в базе** — такого знания в реестре нет; **неоднозначно** — название ведёт к нескольким статьям.",
           "Между шагами: `⇄` статьи ссылаются друг на друга, `→` или `←` ссылка в одну сторону, `·` прямой ссылки нет.", ""]
    for qn in res["вопросы"]:
        out += ["## " + qn["вопрос"], ""]
        for mode, head in (("из головы", "Способ 1 — ИИ по памяти"), ("из окрестности", "Способ 2 — ИИ выбирает из того, что нашла база")):
            r = qn[mode]
            out += ["### " + head, "", r["ответ"], ""]
            for i, s in enumerate(r["шаги"]):
                mark = {"найдено": "", "найдено по синониму": " — *синоним: в базе «%s»*" % s.get("название"), "вне реестра": " — ***нет в базе***",
                        "неоднозначность": " — ***неоднозначно***", "не знание": " — ***не знание***"}[s["исход"]]
                arrow = ""
                if i:
                    p = r["связь соседних шагов"][i - 1]
                    arrow = {"→←": "⇄", "→": "→", "←": "←"}.get(p, "·") + " "
                out.append("%d. %s**%s**%s. %s" % (i + 1, arrow, s["как назвал ИИ"], mark, s["зачем"]))
            out.append("")
    save(DIR, "\n".join(out))
    print("записано", DIR)

elif MODE == "check":
    pools = {p["q"]: p for p in load("pools.json")["вопросы"]}
    result = {"вопросы": [], "итог": {}}
    totals = {}
    for mode, fname in (("из головы", "answer_a.json"), ("из окрестности", "answer_b2.json")):
        t = totals.setdefault(mode, {"шагов": 0, "найдено": 0, "найдено по синониму": 0, "неоднозначность": 0, "не знание": 0, "вне реестра": 0,
                                     "пар соседних шагов": 0, "из них с прямой ссылкой": 0, "с общими соседями, без прямой": 0, "без связи": 0,
                                     "своих знаний у ИИ": 0, "названо «из списка», а в списке нет": 0, "узловых статей": 0})
        for n, item in enumerate(load(fname)["questions"]):
            names = [s["name"] for s in item["route"]]
            res = resolve(names)
            ids = [res[x].get("id") for x in names]
            lk = links([i for i in ids if i])
            pool_names = set()
            if mode == "из окрестности":
                p = pools[QUESTIONS[n]]
                pool_names = {norm(x["название"]) for x in p["окрестность"]} | {norm(a["название"]) for a in p["опорные"] if "название" in a}
            indeg = {int(a): int(b) for a, b in q("select to_id, count(*) from draft.candidate where to_id in (%s) group by to_id;" % ",".join(str(i) for i in ids if i))} if any(ids) else {}
            steps, pairs = [], []
            for s, i in zip(item["route"], ids):
                r = res[s["name"]]
                t["шагов"] += 1
                t[r["исход"]] += 1
                step = {"как назвал ИИ": s["name"], "зачем": s.get("why", ""), **r}
                if i:
                    step["входящих"] = indeg.get(i, 0)
                    t["узловых статей"] += indeg.get(i, 0) > HUB
                if mode == "из окрестности":
                    if s.get("own"):
                        step["своё"] = True
                        t["своих знаний у ИИ"] += 1
                    elif norm(s["name"]) not in pool_names:
                        step["нет в списке"] = True
                        t["названо «из списка», а в списке нет"] += 1
                steps.append(step)
            for a, b in zip(ids, ids[1:]):
                t["пар соседних шагов"] += 1
                if not a or not b:
                    pairs.append("нет знания")
                    t["без связи"] += 1
                elif (a, b) in lk or (b, a) in lk:
                    pairs.append(("→" if (a, b) in lk else "") + ("←" if (b, a) in lk else ""))
                    t["из них с прямой ссылкой"] += 1
                else:
                    c = common(a, b)
                    pairs.append("общих соседей %d" % c)
                    t["с общими соседями, без прямой" if c else "без связи"] += 1
            if len(result["вопросы"]) <= n:
                result["вопросы"].append({"вопрос": QUESTIONS[n]})
            result["вопросы"][n][mode] = {"ответ": item["answer"], "шаги": steps, "связь соседних шагов": pairs}
    for qn in result["вопросы"]:
        a = {s.get("id") for s in qn["из головы"]["шаги"] if s.get("id")}
        b = {s.get("id") for s in qn["из окрестности"]["шаги"] if s.get("id")}
        qn["общих знаний в двух маршрутах"] = len(a & b)
        p = pools[qn["вопрос"]]
        pool_ids = {x["id"] for x in p["окрестность"]} | {x["id"] for x in p["опорные"] if "id" in x}
        qn["знаний маршрута «из головы», которые были в окрестности"] = "%d из %d" % (len(a & pool_ids), len(a))
    result["итог"] = totals
    result["итог"]["запросов к базе"] = len(db_ms)
    result["итог"]["мс на запрос вместе с запуском psql, медиана"] = sorted(db_ms)[len(db_ms) // 2]
    save(os.path.join(HERE, "result.json"), result)
    print(json.dumps(totals, ensure_ascii=False, indent=1))
    for qn in result["вопросы"]:
        print("\n" + qn["вопрос"], "| общих", qn["общих знаний в двух маршрутах"], "| из головы в окрестности", qn["знаний маршрута «из головы», которые были в окрестности"])
        for mode in ("из головы", "из окрестности"):
            r = qn[mode]
            line = []
            for i, s in enumerate(r["шаги"]):
                mark = "" if s["исход"] == "найдено" else " [%s%s]" % (s["исход"], ": " + s["название"] if "название" in s else "")
                line.append(s["как назвал ИИ"] + mark + (" (своё)" if s.get("своё") else "") + (" (нет в списке!)" if s.get("нет в списке") else ""))
                if i < len(r["связь соседних шагов"]):
                    line.append("  <%s>" % r["связь соседних шагов"][i])
            print("  %s:" % mode)
            print("    " + "\n    ".join(line))
