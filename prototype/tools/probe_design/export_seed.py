"""Probe 015: real data for the design concepts page, read from the database atlas_probe (read only).

Stage "core": the six questions of probe 009 with their routes, the ten cards of probe 007, and for every
knowledge of those - its lead paragraph, counts of candidate links and the best 40 candidates (for choosing links).
Stage "seed": adds the neighbours (links chosen for the concept, prototype/design/links.json, + best candidates) one step further and writes
the seed the page embeds.

One-off code. Run from the repository root:
  python -I prototype/tools/probe_design/export_seed.py core  data/probe_design
  python -I prototype/tools/probe_design/export_seed.py seed  data/probe_design prototype/design/links.json prototype/design/seed.json
"""
import json, os, subprocess, sys

DOCKER = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "DockerDesktop", "resources", "bin", "docker.exe")

SQL_QUESTIONS = """
select json_agg(x order by x.id) from (
  select q.id, q.body, q.answer,
    (select json_agg(json_build_object('id', s.knowledge_id, 'why', s.why) order by s.position)
     from atlas.route_step s where s.question_id = q.id and s.knowledge_id is not null) as steps
  from atlas.question q) x;
"""
SQL_CARDS = "select json_agg(knowledge_id) from atlas.description where is_current;"
SQL_NODES = """
select coalesce(json_agg(x), '[]') from (
  select k.id, k.title, left(a.lead, 460) as lead, a.record_kind as kind,
    (select count(*) from draft.candidate c where c.from_id = k.id) as out_n,
    (select count(*) from draft.candidate c where c.to_id = k.id) as in_n,
    (select d.body from atlas.description d where d.knowledge_id = k.id and d.is_current) as card,
    (select coalesce(json_agg(y), '[]') from (
       select l.to_id as id, f.code as fam, lk.label, l.origin
       from atlas.link l join atlas.link_kind lk on lk.id = l.kind_id join atlas.link_family f on f.id = lk.family_id
       where l.from_id = k.id and l.retired_at is null order by f.position, l.id) y) as ai,
    (select coalesce(json_agg(json_build_array(z.id, z.title)), '[]') from (
       select t.knowledge_id as id, t.title,
         (case when exists (select 1 from draft.candidate r where r.from_id = c.to_id and r.to_id = c.from_id) then 3 else 0 end)
         + (case c.place when 1 then 2 when 3 then 1 else 0.5 end) + ln(1 + coalesce(c.clicks, 0)) as s
       from draft.candidate c join draft.article t on t.knowledge_id = c.to_id
       where c.from_id = k.id and t.record_kind = 0 order by s desc, t.knowledge_id limit :n) z) as cand
  from atlas.knowledge k left join draft.article a on a.knowledge_id = k.id
  where k.id = any (string_to_array(:'ids', ',')::int[])) x;
"""


def query(sql, **params):
    args = [DOCKER, "exec", "-i", "atlas-pg-probe", "psql", "-U", "postgres", "-d", "atlas_probe", "-X", "-At", "-q",
            "-v", "ON_ERROR_STOP=1"]
    for k, v in params.items():
        args += ["-v", "%s=%s" % (k, v)]
    res = subprocess.run(args + ["-f", "-"], input=("set client_encoding to 'UTF8';\n" + sql).encode("utf-8"),
                         capture_output=True, timeout=600)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.decode("utf-8", "replace")[:800])
    return json.loads(res.stdout.decode("utf-8").strip() or "null")


def nodes(ids, n):
    out, ids = [], sorted(set(ids))
    for i in range(0, len(ids), 60):
        out += query(SQL_NODES, ids=",".join(map(str, ids[i:i + 60])), n=n)
    return out


def main():
    stage, folder = sys.argv[1], sys.argv[2]
    core_path = os.path.join(folder, "core.json")
    if stage == "core":
        questions = query(SQL_QUESTIONS)
        ids = set(query(SQL_CARDS)) | {s["id"] for q in questions for s in q["steps"]}
        core = {"questions": questions, "nodes": nodes(ids, 40)}
        json.dump(core, open(core_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        # what the helper that chooses links reads: nodes without links of their own
        todo = [{"id": n["id"], "title": n["title"], "lead": n["lead"], "candidates": n["cand"]}
                for n in core["nodes"] if not n["ai"]]
        json.dump(todo, open(os.path.join(folder, "to_link.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("questions", len(questions), "nodes", len(core["nodes"]), "to link", len(todo))
        return
    links_path, seed_path = sys.argv[3], sys.argv[4]
    core = json.load(open(core_path, encoding="utf-8"))
    chosen = json.load(open(links_path, encoding="utf-8")) if os.path.exists(links_path) else {}
    full = {}
    for n in core["nodes"]:
        mine = chosen.get(str(n["id"]), {})                   # card and links written for the concept, not in the database
        made = [dict(l, origin="concept") for l in mine.get("links", [])]
        full[n["id"]] = dict(n, ai=n["ai"] or made, cand=n["cand"][:12], card=n["card"] or mine.get("card"),
                             made=not n["card"] and bool(mine.get("card")))
    near = {l["id"] for n in full.values() for l in n["ai"]} | {c[0] for n in full.values() for c in n["cand"]}
    for n in nodes(near - set(full), 8):
        full[n["id"]] = n
    titles = {}
    for n in full.values():
        for cid, title in n["cand"]:
            if cid not in full:
                titles[cid] = title
    seed = {"questions": core["questions"],
            "nodes": {str(i): {"t": n["title"], "lead": n["lead"] or "", "o": n["out_n"], "i": n["in_n"], "card": n["card"],
                               "made": 1 if n.get("made") else 0,
                               "ai": [[l["id"], l["fam"], l["label"], l["origin"]] for l in n["ai"]],
                               "c": [c[0] for c in n["cand"]]} for i, n in full.items()},
            "far": {str(i): t for i, t in titles.items()}}
    os.makedirs(os.path.dirname(seed_path), exist_ok=True)
    json.dump(seed, open(seed_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("nodes", len(seed["nodes"]), "far titles", len(seed["far"]), "bytes", os.path.getsize(seed_path))


if __name__ == "__main__":
    main()
