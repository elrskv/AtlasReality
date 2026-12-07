"""Probe 011: compute embeddings with a Text Embeddings Inference server and store them in PostgreSQL.

One-off code, standard library only. Rows are read from the database through `docker exec ... psql`
with COPY, so nothing passes through the shell.

Usage:
  python -I embed.py <docker.exe> <tei-url> <select-sql> <target-table> <dims> [prefix] [type] [host-file] [load-path]

  select-sql    must return two columns: an integer id and the text to embed
  target-table  is created as (id integer primary key, v <type>(dims)); an existing one is dropped
  prefix        is put before every text (the e5 models expect "query: " or "passage: "); "-" for none
  type          vector (default) or halfvec
  host-file, load-path
                write the vectors to a file on the host and load it server-side from load-path, the
                same file as the container sees it. Without them the vectors go through the
                `docker exec` pipe, which on this PC passes only about 7.5 MB per second.
"""
import io
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ARGS = sys.argv[1:] + ["", "", "", ""]
DOCKER, URL, SELECT, TABLE, DIMS = ARGS[:5]
PREFIX = "" if ARGS[5] in ("", "-") else ARGS[5]
VTYPE = ARGS[6] or "vector"
HOST_FILE, LOAD_PATH = ARGS[7], ARGS[8]
PSQL = [DOCKER, "exec", "-i", "atlas-pg-probe", "psql", "-U", "postgres", "-d", "atlas_probe",
        "-v", "ON_ERROR_STOP=1", "-q", "-c"]
BATCH, THREADS = 64, 16
UNESCAPE = {"t": "\t", "n": "\n", "r": "\r", "\\": "\\"}
EXTRA_DIGITS = re.compile(r"(\.\d{5})\d+")  # five decimals are plenty for ranking and halve the text


def unescape(s):
    if "\\" not in s:
        return s
    out, i = [], 0
    while i < len(s):
        if s[i] == "\\" and i + 1 < len(s):
            out.append(UNESCAPE.get(s[i + 1], s[i + 1]))
            i += 2
        else:
            out.append(s[i])
            i += 1
    return "".join(out)


def embed(batch):
    ids = [b[0] for b in batch]
    body = json.dumps({"inputs": [PREFIX + (b[1] or "-") for b in batch],
                       "normalize": True, "truncate": True}).encode("utf-8")
    for attempt in range(5):
        try:
            req = urllib.request.Request(URL + "/embed", data=body, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=300) as r:
                raw = r.read().decode("ascii")
            break
        except Exception:  # the server sheds load with 429 when its queue is full
            if attempt == 4:
                raise
            time.sleep(2 * (attempt + 1))
    # the response is [[..],[..]]: reuse the server's number formatting instead of parsing floats
    rows = EXTRA_DIGITS.sub(r"\1", raw.strip()[2:-2]).split("],[")
    if len(rows) != len(ids):
        raise RuntimeError(f"expected {len(ids)} vectors, got {len(rows)}")
    return "".join(f"{i}\t[{v}]\n" for i, v in zip(ids, rows)).encode("ascii")


def batches(stream):
    batch = []
    for line in stream:
        key, _, text = line.rstrip("\n").partition("\t")
        batch.append((key, unescape(text)))
        if len(batch) == BATCH:
            yield batch
            batch = []
    if batch:
        yield batch


def main():
    # storage plain keeps a vector inside its row: a 1024-number vector would otherwise go to TOAST
    subprocess.run(PSQL + [f"drop table if exists {TABLE}; create table {TABLE} (id integer, v {VTYPE}({DIMS})); "
                           f"alter table {TABLE} alter column v set storage plain"], check=True)
    src = subprocess.Popen(PSQL + [f"copy ({SELECT}) to stdout"], stdout=subprocess.PIPE)
    lines = io.TextIOWrapper(src.stdout, encoding="utf-8", newline="\n")
    if HOST_FILE:
        dst, sink = None, open(HOST_FILE, "wb", buffering=8 * 1024 * 1024)
    else:
        dst = subprocess.Popen(PSQL + [f"copy {TABLE} (id, v) from stdin"], stdin=subprocess.PIPE)
        sink = dst.stdin
    done, started, last = 0, time.time(), time.time()
    with ThreadPoolExecutor(THREADS) as pool:
        pending = []
        for batch in batches(lines):
            pending.append((len(batch), pool.submit(embed, batch)))
            while len(pending) >= THREADS * 4:  # keep memory bounded, write in order
                n, fut = pending.pop(0)
                sink.write(fut.result())
                done += n
                if time.time() - last > 30:
                    last = time.time()
                    print(f"{done} rows, {done / (last - started):.0f} per second", flush=True)
        for n, fut in pending:
            sink.write(fut.result())
            done += n
    sink.close()
    if src.wait() != 0 or (dst is not None and dst.wait() != 0):
        raise SystemExit("psql failed")
    seconds = time.time() - started
    load_seconds = 0.0
    if HOST_FILE:
        t0 = time.time()
        subprocess.run(PSQL + [f"copy {TABLE} (id, v) from '{LOAD_PATH}'"], check=True)
        load_seconds = time.time() - t0
        os.remove(HOST_FILE)
    subprocess.run(PSQL + [f"alter table {TABLE} add primary key (id); analyze {TABLE}"], check=True)
    print(json.dumps({"table": TABLE, "rows": done, "seconds": round(seconds, 1),
                      "per_second": round(done / seconds), "load_seconds": round(load_seconds, 1)}))


if __name__ == "__main__":
    main()
