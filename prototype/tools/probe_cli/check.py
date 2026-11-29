import json, sys, importlib.util
sys.argv=[sys.argv[0]]
spec=importlib.util.spec_from_file_location("probe","probe.py"); p=importlib.util.module_from_spec(spec); spec.loader.exec_module(p)
sys.stdout.reconfigure(encoding="utf-8")
K={"fact":"установлено","theory":"теория","hypothesis":"гипотеза","interpretation":"интерпретация"}
for src,model in [("default",None),("sonnet","sonnet")]:
    n=json.loads(open(f"gen-{src}.txt",encoding="utf-8").read())
    items=[f"c{i} [{K[c['kind']]}]: {c['t']}" for i,c in enumerate(n["claims"])]
    items+=[f"f{i} [связь, {K.get(f['kind'],'установлено')}]: «электрон» → «{f['title']}» ({f['rel']}). {f['teaser']} Опора: {f['anchor']}" for i,f in enumerate(n["forks"])]
    pr="\n".join(["Ты — строгий научный редактор. Ниже пункты карточки о понятии «электрон», написанные языковой моделью. Проверь каждый по своим знаниям.",
    "Ищи: неверные даты, числа, имена и авторство; перепутанные причину и следствие; гипотезу, выданную за факт; красивую, но надуманную связь; упрощение, которое искажает смысл.","","\n".join(items),"",
    'Верни ТОЛЬКО JSON-массив, по одному объекту на каждый пункт: {"id": "c0", "verdict": "ok|doubt|wrong", "note": "для ok пустая строка; иначе одно предложение: что не так или что стоит проверить"}',
    "ok — уверен, что верно. doubt — не уверен, спорно или чрезмерно упрощено. wrong — уверен, что это ошибка. Не ставь ok из вежливости."])
    r=p.run("check-"+src,model,pr)
    for v in json.loads(r):
        if v["verdict"]!="ok": print("  ",v["id"],v["verdict"],v["note"])
