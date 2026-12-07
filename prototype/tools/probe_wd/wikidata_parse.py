"""Probe 013, step 3: what the short Wikidata dump (truthy, N-Triples, bz2) gives for the records of the draft.

The dump is one bz2 stream of 43.8 GB (about 780 GB of text). bz2 unpacks on one core at about 40 MB/s of text,
so the file is cut into byte ranges and every range is unpacked in its own process: bz2 blocks are found by their
48-bit mark at any bit offset, and every block is turned into a small stream of its own.

Collected:
  labels.tsv   item, Russian label                       for every item
  descr.tsv    item, Russian description                 for the items of the Russian Wikipedia
  aliases.tsv  item, Russian alias                       for the items of the Russian Wikipedia
  claims.tsv   item, property, item                      every statement "item - property - item" of those items,
                                                         plus P279 (subclass of) of every item
  values.tsv   item, property, kind (t = time, c = coordinates), value   of those items
  stats.json   counters

"The items of the Russian Wikipedia" are read from page_wikidata.tsv (page_props.py).

One-off code. Run:
  python -I prototype/tools/probe_wd/wikidata_parse.py <truthy.nt.bz2> <page_wikidata.tsv> <output folder> [MB of input] [check]
  with "check" the given part is also unpacked in the ordinary way and the two texts are compared.
"""
import bz2, hashlib, json, os, re, sys, time
from collections import Counter
from multiprocessing import Pool

WORKERS = max(2, (os.cpu_count() or 4) - 1)
RANGE = 24 << 20                      # compressed bytes per task
BLOCK = 0x314159265359                # mark of a bz2 block
END = 0x177245385090                  # mark of the end of a bz2 stream
MASK48 = (1 << 48) - 1
E = rb"<http://www\.wikidata\.org/entity/Q(\d+)>"
LIT_RX = re.compile(E + rb" <(http://www\.w3\.org/2000/01/rdf-schema#label|http://schema\.org/description"
                    rb"|http://www\.w3\.org/2004/02/skos/core#altLabel)> \"((?:[^\"\x5c\n]|\x5c.)*)\"@ru \.$", re.M)
CLAIM_RX = re.compile(E + rb" <http://www\.wikidata\.org/prop/direct/P(\d+)> (?:" + E +
                      rb"|\"([^\"\n]*)\"\^\^<http://www\.(w3\.org/2001/XMLSchema#dateTime|opengis\.net/ont/geosparql#wktLiteral)>) \.$", re.M)
ESC_RX = re.compile(rb"\x5c(u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|.)")
ESC = {b"t": " ", b"n": " ", b"r": " ", b'"': '"', b"\x5c": "\x5c"}
RU_MARK = b'"@ru .'
KIND = {b"http://www.w3.org/2000/01/rdf-schema#label": 0, b"http://schema.org/description": 1,
        b"http://www.w3.org/2004/02/skos/core#altLabel": 2}
ours = None


def patterns(mark):
    """Byte patterns that find a 48-bit mark at each of the 8 bit offsets."""
    res = []
    for s in range(8):
        if s == 0:
            res.append((0, mark.to_bytes(6, "big"), 0))
        else:
            res.append((s, ((mark << (8 - s)) & ((1 << 56) - 1)).to_bytes(7, "big")[1:6], 1))
    return res


PATTERNS = [(m, p) for m in (BLOCK, END) for p in patterns(m)]


def marks(buf, limit):
    """Bit positions of block and end marks that start before byte `limit` of the buffer; sorted."""
    found = []
    for mark, (s, pat, lead) in PATTERNS:
        i = buf.find(pat)
        while i >= 0:
            a = i - lead
            if a >= 0 and a + 7 <= len(buf) and (int.from_bytes(buf[a:a + 7], "big") >> (8 - s)) & MASK48 == mark:
                found.append((a * 8 + s, mark == END))
            i = buf.find(pat, i + 1)
    found.sort()
    return [f for f in found if f[0] < limit * 8], [f for f in found if f[0] >= limit * 8]


def block_stream(buf, a, b):
    """Bits [a, b) of the buffer are one bz2 block; make a whole bz2 stream of it."""
    first, last = a // 8, (b + 7) // 8
    n = int.from_bytes(buf[first:last], "big")
    length = b - a
    val = (n >> ((last - first) * 8 - (a - first * 8) - length)) & ((1 << length) - 1)
    crc = (val >> (length - 80)) & 0xFFFFFFFF
    val = (val << 80) | (END << 32) | crc
    bits = length + 80
    pad = -bits % 8
    return b"BZh9" + (val << pad).to_bytes((bits + pad) // 8, "big")


def unescape(b):
    if b"\x5c" not in b:
        return b.decode("utf-8", "replace")
    try:
        if b.isascii():                                     # the dump writes non-ASCII as \\uXXXX
            t = b.decode("unicode_escape")
        else:
            out, pos = [], 0
            for m in ESC_RX.finditer(b):
                out.append(b[pos:m.start()].decode("utf-8", "replace"))
                g = m.group(1)
                out.append(chr(int(g[1:], 16)) if len(g) > 1 else ESC.get(g, g.decode("latin-1")))
                pos = m.end()
            out.append(b[pos:].decode("utf-8", "replace"))
            t = "".join(out)
        return t.encode("utf-16", "surrogatepass").decode("utf-16", "replace")   # glue surrogate pairs
    except (UnicodeError, ValueError):
        return b.decode("utf-8", "replace")


def clean(s):
    return " ".join(s.split()).replace("\x5c", "\x5c\x5c")


def scan(text, res, cnt):
    """Pick the needed lines out of whole lines of N-Triples."""
    labels, descr, aliases, claims, values = res
    cnt["lines"] += text.count(b"\n")
    if RU_MARK in text:
        for m in LIT_RX.finditer(text):
            q, kind = int(m.group(1)), KIND[m.group(2)]
            mine = ours[q >> 3] >> (q & 7) & 1 if (q >> 3) < len(ours) else 0
            if kind == 0:
                labels.append("%d\t%s\n" % (q, clean(unescape(m.group(3)))))
                cnt["ru labels"] += 1
            elif mine:
                (descr if kind == 1 else aliases).append("%d\t%s\n" % (q, clean(unescape(m.group(3)))))
                cnt["ru descriptions of our items" if kind == 1 else "ru aliases of our items"] += 1
    for m in CLAIM_RX.finditer(text):
        q, p = int(m.group(1)), m.group(2)
        mine = ours[q >> 3] >> (q & 7) & 1 if (q >> 3) < len(ours) else 0
        if m.group(3) is not None:
            if mine or p == b"279":
                claims.append("%d\t%s\t%s\n" % (q, p.decode(), m.group(3).decode()))
                cnt["item statements kept"] += 1
            if mine:
                cnt["P" + p.decode()] += 1
        elif mine:
            values.append("%d\t%s\t%s\t%s\n" % (q, p.decode(), "t" if m.group(5)[:2] == b"w3" else "c",
                                                 m.group(4).decode("utf-8", "replace")))
            cnt["values kept"] += 1
            cnt["P" + p.decode()] += 1


def init(items_path):
    global ours
    ours = bytearray(1 << 25)                      # 268 million bits
    with open(items_path, "rb") as f:
        for line in f:
            q = int(line.split(b"\t", 1)[1])
            if (q >> 3) < len(ours):
                ours[q >> 3] |= 1 << (q & 7)


def work(task):
    src, start, stop, size, want_hash = task
    cnt = Counter()
    with open(src, "rb") as f:
        f.seek(start)
        buf = f.read(stop - start + (4 << 20))
        own, after = marks(buf, stop - start)
        while not after and start + len(buf) < size:        # the end of the last block is further on
            buf += f.read(4 << 20)
            own, after = marks(buf, stop - start)
    if not after and own and own[-1][1]:                    # the end mark of the stream is ours
        after = [own.pop()]
    bounds = own + after[:1]
    res = ([], [], [], [], [])
    head, tail, h = None, b"", hashlib.sha1() if want_hash else None
    for (a, is_end), (b, _) in zip(bounds, bounds[1:]):
        if is_end:
            raise ValueError("a second bz2 stream at byte %d: not expected" % (start + a // 8))
        data = bz2.decompress(block_stream(buf, a, b))
        cnt["blocks"] += 1
        cnt["bytes of text"] += len(data)
        if h:
            h.update(data)
        data = tail + data
        cut = data.rfind(b"\n")
        if cut < 0:
            tail = data
            continue
        if head is None:                                    # the first line of the range began in the previous one
            first = data.find(b"\n")
            head, data, cut = data[:first + 1], data[first + 1:], cut - first - 1
        tail = data[cut + 1:]
        if cut >= 0:
            scan(data[:cut + 1], res, cnt)
    return (["".join(r) for r in res], head or b"", tail, cnt, h.digest() if h else None, start)


def main():
    src, items, out_dir = sys.argv[1], sys.argv[2], sys.argv[3]
    limit = int(sys.argv[4]) << 20 if len(sys.argv) > 4 and sys.argv[4].isdigit() else None
    check = "check" in sys.argv[4:]
    os.makedirs(out_dir, exist_ok=True)
    size = os.path.getsize(src)
    upto = min(size, limit) if limit else size
    with open(src, "rb") as f:
        assert f.read(4) == b"BZh9", "not a bz2 file with 900k blocks"
    tasks = [(src, s, min(s + RANGE, upto), size, check) for s in range(0, upto, RANGE)]
    names = ["labels.tsv", "descr.tsv", "aliases.tsv", "claims.tsv", "values.tsv"]
    files = [open(os.path.join(out_dir, n), "w", encoding="utf-8", newline="\n") for n in names]
    cnt, t0, carry, segments = Counter(), time.time(), b"", []
    init(items)
    with Pool(WORKERS, init, (items,)) as pool:
        for n, (parts, head, tail, c, digest, start) in enumerate(pool.imap(work, tasks), 1):
            line = carry + head                              # the line cut by the border of two ranges
            if line.endswith(b"\n"):
                res = ([], [], [], [], [])
                scan(line, res, cnt)
                parts = [a + "".join(b) for a, b in zip(parts, res)]
                carry = tail
            else:
                carry = line + tail
            for f, part in zip(files, parts):
                f.write(part)
            cnt.update(c)
            segments.append((c["bytes of text"], digest))
            if n % 20 == 0 or n == len(tasks):
                done = min(start + RANGE, upto)
                dt = time.time() - t0
                print("%5.1f%%  %6.0f s  text %6.1f GB  %4.0f MB/s of text  left about %4.0f min" % (
                    100 * done / upto, dt, cnt["bytes of text"] / 1e9, cnt["bytes of text"] / dt / 1e6,
                    dt * (upto - done) / done / 60), flush=True)
    for f in files:
        f.close()
    props = {k: v for k, v in cnt.items() if k[0] == "P" and k[1:].isdigit()}
    stats = {"seconds": round(time.time() - t0), "whole input read": limit is None, "workers": WORKERS,
             "compressed bytes read": upto,
             "counters": {k: v for k, v in cnt.items() if k not in props},
             "statements of our items by property, top 60": dict(Counter(props).most_common(60)),
             "bytes": {n: os.path.getsize(os.path.join(out_dir, n)) for n in names}}
    if carry:
        res = ([], [], [], [], [])
        scan(carry + b"\n", res, cnt)
    if check:
        # the same part unpacked in the ordinary way: the text of every range must be the same
        t1, d, bad, total, rest = time.time(), bz2.BZ2Decompressor(), 0, 0, b""
        with open(src, "rb") as f:
            for length, digest in segments:
                while len(rest) < length and not d.eof:
                    rest += d.decompress(f.read(1 << 20))
                bad += hashlib.sha1(rest[:length]).digest() != digest
                total += length
                rest = rest[length:]
        dt = time.time() - t1
        stats["check"] = {"ranges": len(segments), "ranges that differ": bad, "bytes of text": total,
                          "ordinary unpacking, seconds": round(dt, 1), "ordinary MB/s of text": round(total / dt / 1e6, 1)}
    json.dump(stats, open(os.path.join(out_dir, "stats.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(stats, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
