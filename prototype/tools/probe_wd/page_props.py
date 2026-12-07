"""Probe 013, step 1: article -> Wikidata identifier from the page_props table of the Russian Wikipedia.

Reads ruwiki-*-page_props.sql.gz (a MySQL dump: rows (pp_page,'pp_propname','pp_value',pp_sortkey) after INSERT INTO `page_props` VALUES)
and writes page_wikidata.tsv: wiki page id, Wikidata number (Q42 -> 42).

One-off code. Run:
  python -I prototype/tools/probe_wd/page_props.py <page_props.sql.gz> <output folder>
"""
import gzip, json, os, re, sys, time
from collections import Counter

ROW_RX = re.compile(rb"\((\d+),'((?:[^'\\]|\\.)*)','((?:[^'\\]|\\.)*)',(?:NULL|[-0-9.e+]+)\)")


def main():
    src, out_dir = sys.argv[1], sys.argv[2]
    t0, props, n, bad = time.time(), Counter(), 0, 0
    with gzip.open(src, "rb") as f, open(os.path.join(out_dir, "page_wikidata.tsv"), "w", encoding="ascii", newline="\n") as out:
        for line in f:
            for m in ROW_RX.finditer(line):
                name = m.group(2)
                props[name.decode("utf-8", "replace")] += 1
                if name == b"wikibase_item":
                    v = m.group(3)
                    if v[:1] == b"Q" and v[1:].isdigit():
                        out.write("%s\t%s\n" % (m.group(1).decode(), v[1:].decode()))
                        n += 1
                    else:
                        bad += 1
    stats = {"seconds": round(time.time() - t0, 1), "pages with a Wikidata item": n, "unreadable items": bad,
             "rows by property": dict(props.most_common(12))}
    json.dump(stats, open(os.path.join(out_dir, "page_wikidata_stats.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(stats, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
