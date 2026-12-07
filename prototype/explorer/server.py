"""Probe 014: a page to walk the graph of the draft as it is in the database.

A tiny read-only web server. Every request is one SQL query run through `docker exec ... psql`
(the database has no port open to the host). Values from the page reach SQL only as psql variables.

One-off code. Run from the repository root:
  python -I prototype/explorer/server.py [port]
"""
import json, os, subprocess, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
DOCKER = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "DockerDesktop", "resources", "bin", "docker.exe")
if not os.path.exists(DOCKER):
    DOCKER = "docker"

SQL_SEARCH = r"""
select coalesce(json_agg(x), '[]') from (
    select a.knowledge_id as id, a.title, a.record_kind as kind, min(n.norm) as name
    from probe_vec.nm n join draft.article a using (knowledge_id)
    where n.norm like atlas.norm(:'q') || '%'
    group by a.knowledge_id, a.title, a.record_kind, a.text_bytes
    order by (a.record_kind <> 0), (min(length(n.norm)) > length(:'q') + 3), a.text_bytes desc
    limit 15) x;
"""

SQL_TITLE = r"""
select coalesce((select json_build_object('id', n.knowledge_id) from draft.name n join draft.article a using (knowledge_id)
                 where n.norm = atlas.norm(:'q') order by n.is_main desc, (a.record_kind <> 0), a.text_bytes desc limit 1), 'null');
"""

SQL_START = r"""
select json_build_object(
  'cards', (select json_agg(x) from (select k.id, k.title from atlas.knowledge k
            where exists (select 1 from atlas.description d where d.knowledge_id = k.id and d.is_current) order by k.title) x),
  'random', (select json_agg(x) from (select knowledge_id as id, title from draft.article tablesample system (0.05)
             where record_kind = 0 and text_bytes > 15000 limit 8) x));
"""

SQL_KNOWLEDGE = r"""
select json_build_object(
  'id', a.knowledge_id, 'title', a.title, 'kind', a.record_kind, 'lead', a.lead, 'bytes', a.text_bytes,
  'card', (select d.body from atlas.description d where d.knowledge_id = a.knowledge_id and d.is_current),
  'names', (select json_agg(x.name) from (select n.name from draft.name n
            where n.knowledge_id = a.knowledge_id and not n.is_main order by length(n.name) limit 10) x),
  'out_n', (select count(*) from draft.candidate c where c.from_id = a.knowledge_id),
  'in_n', (select count(*) from draft.candidate c where c.to_id = a.knowledge_id),
  'out', (select coalesce(json_agg(x), '[]') from (
            select t.knowledge_id as id, t.title, t.record_kind as kind, c.place, coalesce(c.clicks, 0) as clicks,
                   t.text_bytes as bytes,
                   exists (select 1 from draft.candidate r where r.from_id = c.to_id and r.to_id = c.from_id) as mutual
            from draft.candidate c join draft.article t on t.knowledge_id = c.to_id
            where c.from_id = a.knowledge_id
            order by c.place, coalesce(c.clicks, 0) desc, t.text_bytes desc limit 600) x),
  'in', (select coalesce(json_agg(x), '[]') from (
            select t.knowledge_id as id, t.title, t.record_kind as kind, c.place, coalesce(c.clicks, 0) as clicks
            from draft.candidate c join draft.article t on t.knowledge_id = c.from_id
            where c.to_id = a.knowledge_id
            order by coalesce(c.clicks, 0) desc, c.place limit 40) x),
  'ai', (select coalesce(json_agg(x), '[]') from (
            select l.to_id as id, t.title, f.label as family, k.label as kind_label, l.origin
            from atlas.link l join atlas.link_kind k on k.id = l.kind_id join atlas.link_family f on f.id = k.family_id
            join atlas.knowledge t on t.id = l.to_id
            where l.from_id = a.knowledge_id and l.retired_at is null order by f.position, l.id) x)
) from draft.article a where a.knowledge_id = :id;
"""


def query(sql, **params):
    args = [DOCKER, "exec", "-i", "atlas-pg-probe", "psql", "-U", "postgres", "-d", "atlas_probe",
            "-X", "-At", "-q", "-v", "ON_ERROR_STOP=1"]
    for k, v in params.items():
        args += ["-v", "%s=%s" % (k, v)]
    args += ["-f", "-"]
    res = subprocess.run(args, input=(r"\encoding UTF8" + "\n" + sql).encode("utf-8"), capture_output=True, timeout=30)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.decode("utf-8", "replace")[:500])
    return res.stdout.decode("utf-8").strip() or "null"


class Handler(BaseHTTPRequestHandler):
    def send(self, code, body, ctype):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urlparse(self.path)
        args = parse_qs(url.query)
        try:
            if url.path == "/":
                with open(os.path.join(HERE, "index.html"), "rb") as f:
                    return self.send(200, f.read(), "text/html; charset=utf-8")
            if url.path == "/api/start":
                return self.send(200, query(SQL_START), "application/json")
            if url.path == "/api/search":
                q = " ".join(args.get("q", [""])[0].split())[:80]
                if len(q) < 3:
                    return self.send(200, "[]", "application/json")
                return self.send(200, query(SQL_SEARCH, q=q), "application/json")
            if url.path == "/api/title":
                return self.send(200, query(SQL_TITLE, q=" ".join(args.get("q", [""])[0].split())[:200]), "application/json")
            if url.path == "/api/k":
                return self.send(200, query(SQL_KNOWLEDGE, id=int(args["id"][0])), "application/json")
            self.send(404, "not found", "text/plain")
        except Exception as e:                                  # one-off code: show the error on the page
            self.send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")

    def log_message(self, fmt, *a):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % a))


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", "8090"))
    # all interfaces: the page is meant to be opened from a phone in the home network; set 127.0.0.1 to keep it local
    host = os.environ.get("ATLAS_EXPLORER_HOST", "0.0.0.0")
    print("Atlas explorer: http://%s:%d/" % (host, port), flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
