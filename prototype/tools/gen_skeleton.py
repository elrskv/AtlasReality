"""Проба 003, версия 2: каркас мира — несколько сотен ключевых знаний по девяти областям.

Запуск: python prototype/tools/gen_skeleton.py prototype/skeleton.json
Каждая область — один вызов Claude Code без диалога (Sonnet), затем один вызов на мосты между областями.
"""
import json, re, shutil, subprocess, sys, concurrent.futures as cf

D = {"physics": "Физика", "chem": "Химия", "life": "Жизнь (биология и медицина)", "cosmos": "Космос", "earth": "Земля (геология, климат, океан)",
     "math": "Математика", "tech": "Техника и технологии", "society": "Общество (история, экономика, культура)", "mind": "Мышление (сознание, язык, познание, логика)"}
MUST = {"physics": ["Электрон", "Квантовая электродинамика", "Позитрон", "Опыт Милликена"], "tech": ["Электронный микроскоп"], "life": ["Дыхательная цепь"]}
exe = shutil.which("claude")

def ask(prompt):
    cmd = [exe, "-p", "--output-format", "json", "--model", "sonnet", "--tools", "", "--strict-mcp-config", "--disable-slash-commands",
           "--no-session-persistence", "--system-prompt", "Ты отвечаешь только запрошенным JSON, без пояснений и без markdown."]
    r = subprocess.run(cmd, input=prompt.encode("utf-8"), capture_output=True)
    t = json.loads(r.stdout.decode("utf-8"))["result"].strip()
    return json.loads(re.sub(r"^```\w*\s*|\s*```$", "", t))

def domain(k):
    must = MUST.get(k)
    p = "\n".join([
        "Ты составляешь каркас карты знаний для личного атласа. Область: " + D[k] + ". Язык — русский.",
        "Нужны 4 узла-центра: крупные темы, которые вместе покрывают область. У каждого центра 7 спутников: понятия, явления, теории, открытия, события или изобретения, которые к нему относятся.",
        "Названия — как заголовки энциклопедических статей, 1–4 слова, без пояснений в скобках. Без повторов. Выбирай то, о чём интересно узнать любопытному взрослому: и основы, и неожиданное.",
        "У каждого центра ровно 2 спутника помечены notable: true — самые важные или самые удивительные.",
        ("Обязательно включи как спутники (в подходящие центры) понятия: " + ", ".join("«" + m + "»" for m in must) + "." if must else ""),
        'Верни ТОЛЬКО JSON: {"hubs": [{"title": "...", "sub": [{"title": "...", "notable": true или false}]}]}',
    ])
    return k, ask(p)

with cf.ThreadPoolExecutor(9) as ex:
    doms = dict(ex.map(domain, D))
names = []
for k, v in doms.items():
    for h in v["hubs"]:
        names.append(D[k].split(" (")[0] + ": " + h["title"] + " — " + ", ".join(s["title"] for s in h["sub"]))
bridges = ask("\n".join([
    "Ниже каркас карты знаний: области, центры и их спутники.", "", "\n".join(names), "",
    "Назови 36 мостов между РАЗНЫМИ областями: пары понятий из списка, между которыми есть реальная, проверяемая связь (механизм, закон, историческое событие, изобретение). Старайся, чтобы каждая область участвовала хотя бы в шести мостах. Названия бери из списка буква в букву.",
    'Верни ТОЛЬКО JSON-массив: [{"a": "название", "b": "название", "why": "одно предложение: в чём связь"}]',
]))
json.dump({"domains": doms, "bridges": bridges}, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print({k: sum(len(h["sub"]) + 1 for h in v["hubs"]) for k, v in doms.items()}, "мостов", len(bridges))
