import json, subprocess, sys, time, shutil
D = "physics, chem, life, cosmos, earth, math, tech, society, mind"
GEN = "\n".join([
 "Ты пишешь карточку для личного атласа знаний. Читатель — любопытный взрослый без специальной подготовки по теме. Язык — русский. Тон живой и точный, без воды, без восторгов и без обращений к читателю.",
 "", "Понятие: «электрон»", "Область: Физика", "",
 "Научная точность важнее эффектности. Не выдумывай дат, чисел, имён и цитат: в чём не уверен — не пиши. Гипотезу не выдавай за факт.", "",
 "Верни ТОЛЬКО один JSON-объект без пояснений:",
 '{"desc": "что это такое, до 90 знаков",', ' "domain": "одна из: '+D+'",',
 ' "claims": [от 4 до 6 объектов {"t": "1–3 предложения", "kind": "fact|theory|hypothesis|interpretation", "spec": true или false, "q": "короткий запрос для проверки в Википедии"}],',
 ' "forks": [ровно 5 объектов, по одному каждого type: {"type": "deeper|sideways|history|application|surprise", "title": "название понятия, 1–4 слова, как заголовок статьи энциклопедии", "teaser": "одно предложение, после которого хочется перейти", "domain": "область этого понятия", "rel": "подпись связи от текущего понятия, 2–4 слова", "kind": "статус самой связи", "anchor": "проверяемая опора связи"}]}',
 "", "claims вместе читаются как связный рассказ от простого к глубокому. spec = true, если в тексте есть конкретная дата, число, имя или цитата.",
 "kind: fact — установлено и общепринято; theory — признанная теория или модель с границами применимости; hypothesis — предположение без надёжного подтверждения; interpretation — трактовка, о которой спорят.",
 "type: deeper — на чём это основано, более фундаментальное понятие; sideways — соседнее понятие того же уровня; history — кто и как это открыл или как менялось понимание; application — что это сделало возможным; surprise — неожиданная, но реальная связь с ДАЛЁКОЙ областью знания.",
 "anchor — конкретный механизм, закон, теорема, эксперимент, имя или год, по которым связь можно проверить. Для surprise он обязателен: если проверяемой опоры нет, выбери другую связь."])
exe = shutil.which("claude")
def run(tag, model, prompt):
    cmd = [exe, "-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--disable-slash-commands",
           "--no-session-persistence", "--system-prompt", "Ты отвечаешь только запрошенным JSON, без пояснений и без markdown."]
    if model: cmd += ["--model", model]
    t = time.time()
    r = subprocess.run(cmd, input=prompt.encode("utf-8"), capture_output=True)
    wall = time.time() - t
    out = r.stdout.decode("utf-8", "replace")
    open(f"{tag}.raw.json", "w", encoding="utf-8").write(out)
    try: j = json.loads(out)
    except Exception: print(tag, "BAD OUTPUT", r.returncode, out[:300], r.stderr.decode("utf-8","replace")[:300]); return None
    u = j.get("usage", {})
    print(f"{tag}: wall={wall:.1f}s api={j.get('duration_api_ms',0)/1000:.1f}s err={j.get('is_error')} in={u.get('input_tokens')} cache_w={u.get('cache_creation_input_tokens')} cache_r={u.get('cache_read_input_tokens')} out={u.get('output_tokens')} cost=${j.get('total_cost_usd')} models={list((j.get('modelUsage') or {}).keys())}")
    return j.get("result")
for tag, model in [(a, a if a != "default" else None) for a in sys.argv[1:]]:
    res = run("gen-"+tag, model, GEN)
    if res: open(f"gen-{tag}.txt", "w", encoding="utf-8").write(res)
