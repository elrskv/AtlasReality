"""Собирает prototype/visual-probe.html: вставляет карточки в шаблон visual-probe.src.html.

Запуск: python prototype/tools/build_visual_probe.py <папка с gen-default.txt и card-0..4.txt>
"""
import json, re, sys, os
src = sys.argv[1]
def load(name):
    t = open(os.path.join(src, name), encoding="utf-8").read().strip()
    return json.loads(re.sub(r"^```\w*\s*|\s*```$", "", t))
norm = lambda s: re.sub(r"\s+", " ", s.strip().lower().replace("ё", "е"))
nodes, by = {}, {}
def add(title, domain, **kw):
    k = norm(title)
    if k not in by:
        by[k] = "n%02d" % len(by)
        nodes[by[k]] = {"id": by[k], "title": title, "domain": domain, "desc": "", "claims": [], "forks": []}
    nodes[by[k]].update({a: b for a, b in kw.items() if b})
    return by[k]
def card(nid, c):
    n = nodes[nid]
    n["desc"] = c["desc"]; n["domain"] = c.get("domain") or n["domain"]
    n["claims"] = [{"t": x["t"], "kind": x["kind"]} for x in c["claims"]]
    for f in c["forks"]:
        to = add(f["title"], f["domain"], teaser=None if nodes.get(by.get(norm(f["title"]), ""), {}).get("teaser") else f["teaser"], anchor=None if nodes.get(by.get(norm(f["title"]), ""), {}).get("anchor") else f.get("anchor"))
        if to != nid:
            n["forks"].append({"to": to, "type": f["type"], "title": nodes[to]["title"], "teaser": f["teaser"]})
root = load("gen-default.txt")
rid = add("Электрон", "physics")
card(rid, root)
for i, f in enumerate(root["forks"]):
    card(by[norm(f["title"])], load("card-%d.txt" % i))
data = json.dumps({"root": rid, "nodes": nodes}, ensure_ascii=False).replace("</", "<" + chr(92) + "/")
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
html = open(os.path.join(here, "visual-probe.src.html"), encoding="utf-8").read()
assert "/*DATA*/null" in html
open(os.path.join(here, "visual-probe.html"), "w", encoding="utf-8").write(html.replace("/*DATA*/null", data))
print(len(nodes), "узлов;", sum(1 for n in nodes.values() if n["claims"]), "с карточкой;", len(data), "байт данных")
