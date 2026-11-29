"""Собирает prototype/visual-probe-galaxy.html: каркас -> раскладка «галактика» (звёзды вразброс,
территории с общими границами, линии переходов) -> шаблон visual-probe-galaxy.src.html.

Запуск: python prototype/tools/build_visual_probe_galaxy.py <папка с gen-default.txt и card-0..4.txt> [имена страниц без .src.html]
"""
import json, math, os, random, re, sys

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1]
sk = json.load(open(os.path.join(here, "skeleton.json"), encoding="utf-8"))
NAMES = {"physics": "Физика", "chem": "Химия", "life": "Жизнь", "cosmos": "Космос", "earth": "Земля", "math": "Математика", "tech": "Техника", "society": "Общество", "mind": "Мышление"}
RING = ["math", "cosmos", "earth", "life", "mind", "society", "tech", "chem"]
ORDER = ["physics"] + RING
rng = random.Random(23)
nodes, edges, by, domains, clusters = [], [], {}, [], []


def norm(s):
    return re.sub(r"\s+", " ", s.strip().lower().replace("ё", "е"))


def add(t, d, r, x, y, **kw):
    nodes.append({"t": t, "d": d, "r": r, "x": x, "y": y, **kw})
    by.setdefault(norm(t), len(nodes) - 1)
    return len(nodes) - 1


def dist(a, b):
    return math.hypot(nodes[a]["x"] - nodes[b]["x"], nodes[a]["y"] - nodes[b]["y"])


# 1. Stars: four loose clusters per territory, relaxed so nothing overlaps.
for k in ORDER:
    if k == "physics":
        cx = cy = 0.0
    else:
        a = RING.index(k) / 8 * math.tau - math.pi / 2 + rng.uniform(-.07, .07)
        rr = 655 + rng.uniform(-40, 40)
        cx, cy = math.cos(a) * rr, math.sin(a) * rr
    a0, mine, hubs = rng.uniform(0, math.tau), [], []
    for hi, h in enumerate(sk["domains"][k]["hubs"][:4]):
        a = a0 + hi / 4 * math.tau + rng.uniform(-.3, .3)
        hr = 150 + rng.uniform(-30, 25)
        hid = add(h["title"], k, 2, cx + math.cos(a) * hr, cy + math.sin(a) * hr)
        hubs.append(hid)
        mine.append(hid)
        cl = [hid]
        for s in h["sub"][:7]:
            sa, sr = rng.uniform(0, math.tau), rng.uniform(50, 118)
            sid = add(s["title"], k, 1 if s.get("notable") else 0, nodes[hid]["x"] + math.cos(sa) * sr, nodes[hid]["y"] + math.sin(sa) * sr, h=hid)
            cl.append(sid)
            mine.append(sid)
        clusters.append(cl)
    for _ in range(80):
        for i in mine:
            for j in mine:
                if i >= j:
                    continue
                d = dist(i, j)
                if d < 50:
                    ux, uy = ((nodes[i]["x"] - nodes[j]["x"]) / d, (nodes[i]["y"] - nodes[j]["y"]) / d) if d else (1.0, 0.0)
                    p = (50 - d) / 2
                    nodes[i]["x"] += ux * p
                    nodes[i]["y"] += uy * p
                    nodes[j]["x"] -= ux * p
                    nodes[j]["y"] -= uy * p
        for i in mine:  # keep the territory compact
            dx, dy = nodes[i]["x"] - cx, nodes[i]["y"] - cy
            d = math.hypot(dx, dy)
            if d > 285:
                nodes[i]["x"] -= dx / d * (d - 285) * .5
                nodes[i]["y"] -= dy / d * (d - 285) * .5
    domains.append({"k": k, "name": NAMES[k], "x": round(cx), "y": round(cy), "ids": mine})

# 1.5. Borderlands: a knowledge that a bridge ties to a neighbouring territory belongs to both. Such stars move
#      towards each other until they meet at the border, and remember the second territory (d2).
CENTER = {d["k"]: (d["x"], d["y"]) for d in domains}
moved = set()
for b in sk["bridges"]:
    a, c = by.get(norm(b["a"])), by.get(norm(b["b"]))
    if a is None or c is None or a == c or nodes[a]["d"] == nodes[c]["d"]:
        continue
    (ax, ay), (bx, by_) = CENTER[nodes[a]["d"]], CENTER[nodes[c]["d"]]
    if math.hypot(ax - bx, ay - by_) > 720:  # not neighbours: stays a long bridge
        continue
    mx, my = (ax + bx) / 2 + rng.uniform(-90, 90), (ay + by_) / 2 + rng.uniform(-90, 90)
    for i, o in ((a, c), (c, a)):
        nodes[i].setdefault("d2", nodes[o]["d"])
        if i in moved or nodes[i]["r"] == 2:
            continue
        moved.add(i)
        cx_, cy_ = CENTER[nodes[i]["d"]]
        dx, dy = mx - cx_, my - cy_
        dl = math.hypot(dx, dy)
        back = 30 + rng.uniform(0, 35)  # stays a little on its own side
        nodes[i]["x"], nodes[i]["y"] = mx - dx / dl * back, my - dy / dl * back
for _ in range(60):
    for i in range(len(nodes)):
        for j in range(i + 1, len(nodes)):
            d = dist(i, j)
            if d < 46:
                ux, uy = ((nodes[i]["x"] - nodes[j]["x"]) / d, (nodes[i]["y"] - nodes[j]["y"]) / d) if d else (1.0, 0.0)
                p = (46 - d) / 2
                wi, wj = (0.3 if i in moved else 1), (0.3 if j in moved else 1)
                nodes[i]["x"] += ux * p * wi
                nodes[i]["y"] += uy * p * wi
                nodes[j]["x"] -= ux * p * wj
                nodes[j]["y"] -= uy * p * wj

# 2. Lanes: a spanning tree inside each cluster, the closest pair between neighbouring clusters, a few short extras.
have = set()


def lane(a, b, kind, *extra):
    key = (min(a, b), max(a, b))
    if a == b or key in have:
        return
    have.add(key)
    edges.append([a, b, kind, *extra])


for cl in clusters:
    inside, rest = [cl[0]], set(cl[1:])
    while rest:
        a, b = min(((i, j) for i in inside for j in rest), key=lambda p: dist(p[0], p[1]))
        lane(a, b, "s")
        inside.append(b)
        rest.discard(b)
for ci in range(0, len(clusters), 4):
    four = clusters[ci:ci + 4]
    for i in range(4):
        a, b = min(((x, y) for x in four[i] for y in four[(i + 1) % 4]), key=lambda p: dist(p[0], p[1]))
        lane(a, b, "h")
for d in domains:
    for i in d["ids"]:
        near = sorted((j for j in d["ids"] if j != i), key=lambda j: dist(i, j))[:2]
        for j in near:
            if dist(i, j) < 88 and rng.random() < .5:
                lane(i, j, "s")
nb = 0
for b in sk["bridges"]:
    a, c = by.get(norm(b["a"])), by.get(norm(b["b"]))
    if a is not None and c is not None and a != c and nodes[a]["d"] != nodes[c]["d"]:
        lane(a, c, "b", b.get("why", ""))
        nb += 1

# 3. Territories: each star claims space around itself. A territory holds the ground wherever its claim is at least
#    KEEP of the strongest neighbour's, so two territories overlap where both are strong: that overlap is the
#    borderland, drawn as a zone of its own. Contour by marching squares, then smoothed.
SIG, T, STEP, KEEP = 56.0, 0.42, 9.0, 0.22
TABLE = {1: ["lb"], 2: ["br"], 3: ["lr"], 4: ["tr"], 5: ["tl", "br"], 6: ["tb"], 7: ["tl"], 8: ["tl"], 9: ["tb"], 10: ["tr", "lb"], 11: ["tr"], 12: ["lr"], 13: ["br"], 14: ["lb"]}


def field(ids, x, y):
    f = 0.0
    for i in ids:
        dx, dy = x - nodes[i]["x"], y - nodes[i]["y"]
        q = dx * dx + dy * dy
        if q < 40000:
            f += math.exp(-q / (2 * SIG * SIG))
    return f


def claim(d, x, y):
    own = field(d["ids"], x, y)
    if own <= .05:
        return -1.0
    others = [o["ids"] for o in domains if o is not d and math.hypot(o["x"] - d["x"], o["y"] - d["y"]) < 1000]
    return min(own - T, own - KEEP * max([field(o, x, y) for o in others] or [0.0]))


def contour(ids, fn):
    x0, y0 = min(nodes[i]["x"] for i in ids) - 130, min(nodes[i]["y"] for i in ids) - 130
    nx = int((max(nodes[i]["x"] for i in ids) + 130 - x0) / STEP) + 2
    ny = int((max(nodes[i]["y"] for i in ids) + 130 - y0) / STEP) + 2
    g = [[-1.0] * nx for _ in range(ny)]
    for r in range(ny):
        for c in range(nx):
            g[r][c] = fn(x0 + c * STEP, y0 + r * STEP)

    def pt(r1, c1, r2, c2):
        a, b = g[r1][c1], g[r2][c2]
        t = a / (a - b) if a != b else .5
        return (round(x0 + (c1 + (c2 - c1) * t) * STEP, 1), round(y0 + (r1 + (r2 - r1) * t) * STEP, 1))

    link = {}
    for r in range(ny - 1):
        for c in range(nx - 1):
            code = (g[r][c] > 0) * 8 + (g[r][c + 1] > 0) * 4 + (g[r + 1][c + 1] > 0) * 2 + (g[r + 1][c] > 0)
            if code in (0, 15):
                continue
            side = {"t": (r, c, r, c + 1), "r": (r, c + 1, r + 1, c + 1), "b": (r + 1, c, r + 1, c + 1), "l": (r, c, r + 1, c)}
            for pair in TABLE[code]:
                a, b = pt(*side[pair[0]]), pt(*side[pair[1]])
                link.setdefault(a, []).append(b)
                link.setdefault(b, []).append(a)
    loops, used = [], set()
    for start in link:
        if start in used:
            continue
        loop, cur, prev = [start], start, None
        used.add(start)
        while True:
            nxt = [p for p in link[cur] if p != prev and p not in used]
            if not nxt:
                break
            prev, cur = cur, nxt[0]
            used.add(cur)
            loop.append(cur)
        if len(loop) > 8 and loop[0] in link[loop[-1]]:
            loops.append(loop)
    path = ""
    for loop in loops:
        for _ in range(2):  # Chaikin smoothing
            sm = []
            for i in range(len(loop)):
                a, b = loop[i], loop[(i + 1) % len(loop)]
                sm.append((a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25))
                sm.append((a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75))
            loop = sm
        path += "M" + "L".join("%.0f %.0f" % p for p in loop[::2]) + "Z"
    return path


for d in domains:
    d["path"] = contour(d["ids"], lambda x, y, d=d: claim(d, x, y))
zones = []
for i, da in enumerate(domains):
    for db in domains[i + 1:]:
        if math.hypot(da["x"] - db["x"], da["y"] - db["y"]) > 720:
            continue
        zp = contour(da["ids"] + db["ids"], lambda x, y: min(claim(da, x, y), claim(db, x, y)))
        if zp:
            zones.append({"a": da["k"], "b": db["k"], "path": zp})


# 4. Written cards and the doors that lead beyond the skeleton.
def load(name):
    t = open(os.path.join(src, name), encoding="utf-8").read().strip()
    return json.loads(re.sub(r"^```\w*\s*|\s*```$", "", t))


def card(nid, c):
    n, forks, fresh = nodes[nid], [], []
    for f in c["forks"]:
        to = by.get(norm(f["title"]))
        if to is None:
            to = add(f["title"], f["domain"] if f["domain"] in NAMES else n["d"], 0, 0, 0, out=True, p=nid, teaser=f["teaser"])
            fresh.append(to)
        if to != nid:
            forks.append({"to": to, "type": f["type"], "teaser": f["teaser"]})
            if to not in fresh:
                lane(nid, to, "f")  # a link the card found between two skeleton stars: drawn once both are open
    dom = next(d for d in domains if d["k"] == n["d"])
    base = math.atan2(n["y"] - dom["y"], n["x"] - dom["x"])
    for i, to in enumerate(fresh):
        a = base + ((i / (len(fresh) - 1) - .5) * 2.2 if len(fresh) > 1 else 0)
        dd = 40 + (i % 2) * 16
        nodes[to]["x"], nodes[to]["y"] = n["x"] + math.cos(a) * dd, n["y"] + math.sin(a) * dd
        edges.append([nid, to, "o"])
    n["card"] = {"desc": c["desc"], "claims": [{"t": x["t"], "kind": x["kind"]} for x in c["claims"]], "forks": forks}


root = load("gen-default.txt")
start = by[norm("Электрон")]
card(start, root)
for i, f in enumerate(root["forks"]):
    t = by.get(norm(f["title"]))
    if t is not None:
        card(t, load("card-%d.txt" % i))
qed = by.get(norm("Квантовая электродинамика"))

# 5. Every link of every knowledge, with its kind: what the "inside" view shows. The skeleton has no link kinds and
#    no knowledge with dozens of links, so for this probe kinds are assigned at random and extra links are invented:
#    the question is how 2, 20 or 100 links look, not whether these particular links are true.
LT = 8  # вид, часть, вызывает, делает возможным, предшествует, объясняется через, требует понимания, применяется в
DOOR = {"deeper": 5, "sideways": 0, "history": 4, "application": 7, "surprise": 3}
links = [dict() for _ in nodes]
lr = random.Random(7)


def link(a, b, t):
    if a != b and b not in links[a]:
        links[a][b] = t
        links[b].setdefault(a, t)


for n_i, n in enumerate(nodes):
    for f in (n.get("card") or {}).get("forks", []):
        link(n_i, f["to"], DOOR.get(f["type"], 0))
for e in edges:
    if e[2] != "o":
        link(e[0], e[1], lr.randrange(LT))
inner = [i for i, n in enumerate(nodes) if not n.get("out")]
want = {start: 100}
for i in inner:
    if nodes[i]["r"] == 2 and i != start:
        want[i] = lr.choice([0, 0, 0, 14, 24, 42])
for i, total in want.items():
    weights = [lr.random() ** 2 + .05 for _ in range(LT)]
    own = [j for j in inner if nodes[j]["d"] == nodes[i]["d"]]
    guard = 0
    while len(links[i]) < total and guard < 5000:
        guard += 1
        link(i, lr.choice(own if lr.random() < .55 else inner), lr.choices(range(LT), weights)[0])
for n in nodes:
    n["x"], n["y"] = round(n["x"], 1), round(n["y"], 1)
for d in domains:
    del d["ids"]
data = {"links": [[[b, t] for b, t in l.items()] for l in links], "domains": domains, "zones": zones, "nodes": nodes, "edges": edges, "extent": 1010, "start": start, "opened": [start] + ([qed] if qed is not None else [])}
blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<" + chr(92) + "/")
for name in sys.argv[2:] or ["visual-probe-galaxy"]:  # one layout feeds every page built on it
    html = open(os.path.join(here, name + ".src.html"), encoding="utf-8").read()
    assert "/*DATA*/null" in html
    open(os.path.join(here, name + ".html"), "w", encoding="utf-8").write(html.replace("/*DATA*/null", blob))
print(len(nodes), "узлов;", len(edges), "линий; мостов", nb, "; контуров:", [d["path"].count("M") for d in domains], "; пограничных звёзд", sum("d2" in n for n in nodes), "; зон пересечения", len(zones), ";", len(blob), "байт")
