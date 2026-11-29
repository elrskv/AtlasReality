"""Собирает prototype/visual-probe-2.html: каркас (skeleton.json) + написанные карточки -> раскладка -> шаблон.

Запуск: python prototype/tools/build_visual_probe2.py <папка с gen-default.txt и card-0..4.txt>
"""
import json, math, os, random, re, sys
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1]
sk = json.load(open(os.path.join(here, "skeleton.json"), encoding="utf-8"))
norm = lambda s: re.sub(r"\s+", " ", s.strip().lower().replace("ё", "е"))
NAMES = {"physics": "Физика", "chem": "Химия", "life": "Жизнь", "cosmos": "Космос", "earth": "Земля", "math": "Математика", "tech": "Техника", "society": "Общество", "mind": "Мышление"}
RING = ["math", "cosmos", "earth", "life", "mind", "society", "tech", "chem"]
R_DOM, R_HUB, R_SAT = 640, 168, 58
rng = random.Random(11)
nodes, edges, by, domains = [], [], {}, []
def add(t, d, r, x, y, **kw):
    nodes.append({"t": t, "d": d, "r": r, "x": round(x, 1), "y": round(y, 1), **kw})
    by.setdefault(norm(t), len(nodes) - 1)
    return len(nodes) - 1
for k in ["physics"] + RING:
    if k == "physics": cx = cy = 0.0
    else:
        a = RING.index(k) / 8 * math.tau - math.pi / 2
        rr = R_DOM + rng.uniform(-45, 45)
        cx, cy = math.cos(a) * rr, math.sin(a) * rr
    hubs, blob, a0 = [], [[round(cx), round(cy), 150]], rng.uniform(0, math.tau)
    for hi, h in enumerate(sk["domains"][k]["hubs"][:4]):
        a = a0 + hi / 4 * math.tau + rng.uniform(-.18, .18)
        hx, hy = cx + math.cos(a) * (R_HUB + rng.uniform(-16, 16)), cy + math.sin(a) * (R_HUB + rng.uniform(-16, 16))
        hid = add(h["title"], k, 2, hx, hy); hubs.append(hid); blob.append([round(hx), round(hy), 116])
        s0, subs, ids = rng.uniform(0, math.tau), h["sub"][:7], []
        for si, s in enumerate(subs):
            sa = s0 + si / len(subs) * math.tau
            sid = add(s["title"], k, 1 if s.get("notable") else 0, hx + math.cos(sa) * R_SAT, hy + math.sin(sa) * R_SAT, h=hid)
            ids.append(sid); edges.append([hid, sid, "s"])
        for i in range(len(ids)): edges.append([ids[i], ids[(i + 1) % len(ids)], "r"])
    for i in range(len(hubs)): edges.append([hubs[i], hubs[(i + 1) % len(hubs)], "h"])
    domains.append({"k": k, "name": NAMES[k], "x": round(cx), "y": round(cy), "blob": blob})
nb = 0
for b in sk["bridges"]:
    a, c = by.get(norm(b["a"])), by.get(norm(b["b"]))
    if a is not None and c is not None and a != c and nodes[a]["d"] != nodes[c]["d"]:
        edges.append([a, c, "b", b.get("why", "")]); nb += 1
def load(name):
    t = open(os.path.join(src, name), encoding="utf-8").read().strip()
    return json.loads(re.sub(r"^```\w*\s*|\s*```$", "", t))
def card(nid, c):
    n, forks, fresh = nodes[nid], [], []
    for f in c["forks"]:
        to = by.get(norm(f["title"]))
        if to is None:
            to = add(f["title"], f["domain"] if f["domain"] in NAMES else n["d"], 0, 0, 0, out=True, p=nid, teaser=f["teaser"]); fresh.append(to)
        if to != nid: forks.append({"to": to, "type": f["type"], "teaser": f["teaser"]})
    hub = nodes[n.get("h", nid)] if "h" in n else {"x": n["x"], "y": n["y"] + 1}
    base = math.atan2(n["y"] - hub["y"], n["x"] - hub["x"])
    for i, to in enumerate(fresh):
        a = base + ((i / (len(fresh) - 1) - .5) * 1.9 if len(fresh) > 1 else 0)
        d = 46 + (i % 2) * 20
        nodes[to]["x"], nodes[to]["y"] = round(n["x"] + math.cos(a) * d, 1), round(n["y"] + math.sin(a) * d, 1)
        edges.append([nid, to, "o"])
    n["card"] = {"desc": c["desc"], "claims": [{"t": x["t"], "kind": x["kind"]} for x in c["claims"]], "forks": forks}
root = load("gen-default.txt")
start = by[norm("Электрон")]
card(start, root)
for i, f in enumerate(root["forks"]):
    t = by.get(norm(f["title"]))
    if t is not None: card(t, load("card-%d.txt" % i))
qed = by.get(norm("Квантовая электродинамика"))
data = {"domains": domains, "nodes": nodes, "edges": edges, "ring": R_SAT, "extent": R_DOM + R_HUB + 150, "start": start, "opened": [start] + ([qed] if qed is not None else [])}
blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<" + chr(92) + "/")
html = open(os.path.join(here, "visual-probe-2.src.html"), encoding="utf-8").read()
assert "/*DATA*/null" in html
open(os.path.join(here, "visual-probe-2.html"), "w", encoding="utf-8").write(html.replace("/*DATA*/null", blob))
print(len(nodes), "узлов;", sum(1 for n in nodes if n.get("out")), "вне каркаса;", sum(1 for n in nodes if n.get("card")), "с карточкой; мостов", nb, "из", len(sk["bridges"]), ";", len(blob), "байт")
