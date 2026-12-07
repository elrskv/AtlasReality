"""Probe 012: names the parsing of probe 006 threw away.

One pass over pages-articles.xml.bz2. Collects three things the parser of probe 006 dropped:
  anchors.tsv            target title, link text, how many times in the chunk
                         ([[Target|link text]]: how other articles call the target)
  bold.tsv               page id, bold term from the beginning of the article
                         ('''second name''' in the first paragraphs)
  section_redirects.tsv  redirect title, target title, section
                         (#REDIRECT [[Target#Section]]: the redirect names a part, not the whole article)

One-off code. Run:
  python -I prototype/tools/probe_names/extra_names.py <pages-articles.xml.bz2> <output folder> [MB of input to read]
"""
import bz2, json, os, re, sys, threading, time
from collections import Counter
from multiprocessing import Pool

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "probe_text"))
import parse  # the parser of probe 006

parse.lead_paragraph = lambda s: s  # keep the raw beginning of the article, with ''' in place

ANCHOR_RX = re.compile(r"\[\[([^\[\]|{}\n]+)\|([^\[\]|{}\n]+)\]\]")
BOLD_RX = re.compile(r"'''(.+?)'''")
REDIR_TEXT_RX = re.compile(r"#\s*(?:REDIRECT|ПЕРЕНАПРАВЛЕНИЕ|ПЕРЕНАПР)\s*:?\s*\[\[([^\]|#]+)#([^\]|]+)", re.I)
QUOTES_RX = re.compile(r"'{2,}")
SKIP_NS = parse.MEDIA | parse.CATEGORY
STRESS = "́"


def clean(s):
    s = parse.TAG_RX.sub("", QUOTES_RX.sub("", s)).replace(STRESS, "").replace(" ", " ")
    s = " ".join(s.split()).strip(" ,;:")
    if len(s) > 2 and s[0] in "«\"" and s[-1] in "»\"" and not any(q in s[1:-1] for q in "«»\""):
        s = s[1:-1].strip()
    return s.replace("\\", "\\\\")


def esc(s):
    """A title for a COPY text file: one line, no tabs, backslashes doubled."""
    return " ".join(s.split()).replace("\\", "\\\\")


def work(data):
    s = data.decode("utf-8", "replace")
    anchors, bold, sect = Counter(), [], []
    cnt = Counter()
    for pm in parse.PAGE_RX.finditer(s):
        page = pm.group(1)
        if parse.NS_RX.search(page).group(1) != "0":
            continue
        pid = parse.ID_RX.search(page).group(1)
        title = parse.unxml(parse.TITLE_RX.search(page).group(1))
        tm = parse.TEXT_RX.search(page)
        text = parse.unxml(tm.group(2)) if tm else ""
        if parse.REDIR_RX.search(page):
            cnt["redirects"] += 1
            m = REDIR_TEXT_RX.search(text)
            if m:
                cnt["redirects to a section"] += 1
                sect.append("%s\t%s\t%s\n" % (esc(title), esc(m.group(1)), esc(m.group(2))))
            continue
        cnt["articles"] += 1
        body = parse.DROP_RX.sub("", parse.COMMENT_RX.sub("", text))
        for m in ANCHOR_RX.finditer(body):
            target = parse.norm(m.group(1))
            if target is None or (":" in target and target.split(":", 1)[0].lower() in SKIP_NS):
                continue
            a = clean(m.group(2))
            if 2 <= len(a) <= 100 and a.lower() != target.lower():
                anchors[(target.replace("\\", "\\\\"), a)] += 1
                cnt["links with their own text"] += 1
        raw_lead = parse.article(text)[2].lstrip()[:1500]
        seen = set()
        for m in BOLD_RX.finditer(raw_lead):
            b = clean(m.group(1))
            if 2 <= len(b) <= 100 and "\t" not in b and b.lower() not in seen:
                seen.add(b.lower())
                bold.append("%s\t%s\n" % (pid, b))
                cnt["bold terms"] += 1
    return ("".join("%s\t%s\t%d\n" % (t, a.replace("\t", " "), n) for (t, a), n in anchors.items()),
            "".join(bold), "".join(sect), cnt)


def main():
    src, out_dir = sys.argv[1], sys.argv[2]
    limit = int(sys.argv[3]) << 20 if len(sys.argv) > 3 else None
    os.makedirs(out_dir, exist_ok=True)
    total, t0 = os.path.getsize(src), time.time()
    state = {"pos": 0}
    sem = threading.Semaphore(parse.WORKERS * 3)

    def chunks():
        tail = b""
        with open(src, "rb") as f, bz2.BZ2File(f) as bz:
            while True:
                piece = bz.read(parse.CHUNK)
                if not piece:
                    break
                state["pos"] = f.tell()
                data = tail + piece
                cut = data.rfind(b"</page>")
                if cut < 0:
                    tail = data
                    continue
                tail = data[cut + 7:]
                sem.acquire()
                yield data[:cut + 7]
                if limit and state["pos"] >= limit:
                    break

    names = ["anchors.tsv", "bold.tsv", "section_redirects.tsv"]
    files = [open(os.path.join(out_dir, n), "w", encoding="utf-8", newline="\n") for n in names]
    cnt, n = Counter(), 0
    with Pool(parse.WORKERS) as pool:
        for res in pool.imap(work, chunks()):
            sem.release()
            for f, part in zip(files, res[:3]):
                f.write(part)
            cnt.update(res[3])
            n += 1
            if n % 100 == 0:
                print("%5.1f%%  %5.0f s  articles %d" % (100 * state["pos"] / total, time.time() - t0, cnt["articles"]), flush=True)
    for f in files:
        f.close()
    stats = {"seconds": round(time.time() - t0), "whole input read": limit is None, "counters": dict(cnt),
             "bytes": {n: os.path.getsize(os.path.join(out_dir, n)) for n in names}}
    json.dump(stats, open(os.path.join(out_dir, "extra_names_stats.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(stats, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
