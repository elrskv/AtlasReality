"""Проба 004, вторая попытка: каркас размечает ИИ пачкой, без запросов к Википедии.

Берёт уже скачанный список тем (физика, уровень 5), отдаёт Sonnet пачку названий и просит для каждой
русское название и связи с семейством и видом. Меряет время и качество одной пачки.

Запуск: python prototype/tools/probe_fill/probe_llm.py <папка кэша пробы> [размер пачки]
"""
import glob, json, os, re, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
N = int(sys.argv[2]) if len(sys.argv) > 2 else 60
FAMILIES = ["устройство", "причина", "объяснение", "история", "применение", "родство и спор"]

# the level-5 physics list is the cached page that holds its heading
text = ""
for f in glob.glob(os.path.join(sys.argv[1], "*.json")):
    d = json.load(open(f, encoding="utf-8"))
    w = d.get("parse", {}).get("wikitext", "") if isinstance(d, dict) else ""
    if d.get("parse", {}).get("title", "").endswith("Level 5/Physical sciences/Physics"):
        text = w
titles = []
for line in text.split("\n"):
    m = re.match(r"^#+\s*(.*)$", line)
    link = m and re.search(r"\[\[([^\]|#]+)", re.sub(r"\(\[\[Wikipedia:[^)]*\)", "", m.group(1)))
    if link and ":" not in link.group(1):
        titles.append(link.group(1).strip())
titles = list(dict.fromkeys(titles))
batch = titles[300:300 + N]

PROMPT = (
    "Ты размечаешь каркас графа знаний. Ниже список тем (английские названия статей энциклопедии). "
    "Для каждой темы дай русское название, как в русской энциклопедии, и от 4 до 6 связей с другими знаниями. "
    "Связь читается от темы к другому знанию. Другое знание называй по-русски; если оно есть в списке, это хорошо, но не обязательно. "
    "У связи есть семейство — одно из: " + ", ".join(FAMILIES) + " — и вид: короткая фраза, точно называющая отношение "
    "(например: частный случай, открыто кем, измеряется в, следует из, противоположность). "
    "Не выдумывай фактов. Ответь только JSON-массивом без пояснений и без ограждения кодом: "
    '[{"en": "название из списка", "ru": "русское название", "links": [{"to": "знание", "family": "семейство", "kind": "вид"}]}]. '
    "Список тем: " + "; ".join(batch)
)
cmd = [shutil.which("claude"), "-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--disable-slash-commands",
       "--no-session-persistence", "--system-prompt", "Отвечай только JSON.", "--model", "sonnet"]
t = time.time()
r = subprocess.run(cmd, input=PROMPT.encode("utf-8"), capture_output=True)
sec = time.time() - t
env = json.loads(r.stdout.decode("utf-8"))
out = json.loads(re.search(r"\[.*\]", env["result"], re.S).group(0))
links = [l for x in out for l in x.get("links", [])]
ru = {x["ru"].strip().lower() for x in out if x.get("ru")}
res = {"batch": len(batch), "returned": len(out), "seconds": round(sec), "links": len(links),
       "bad_family": sum(l.get("family") not in FAMILIES for l in links), "kinds": len({l.get("kind", "").strip().lower() for l in links}),
       "inside_batch": sum(l.get("to", "").strip().lower() in ru for l in links), "usage": env.get("usage"), "cost_usd": env.get("total_cost_usd"),
       "list_total": len(titles), "items": out}
json.dump(res, open(os.path.join(HERE, "result_llm.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print({k: v for k, v in res.items() if k != "items"})
for x in out[:6]:
    print(x["en"], "=", x["ru"], "|", "; ".join(l["kind"] + " -> " + l["to"] for l in x["links"]))
