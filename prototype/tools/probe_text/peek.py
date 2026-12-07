"""Проба 006: посмотреть глазами на результат parse.py — случайные статьи с первым абзацем и ссылками.

Запуск: python -I prototype/tools/probe_text/peek.py <папка с результатом> [сколько статей] [nolead]
"""
import os, random, sys

src = sys.argv[1]
n = int(sys.argv[2]) if len(sys.argv) > 2 else 20
only_nolead = len(sys.argv) > 3 and sys.argv[3] == "nolead"
sys.stdout.reconfigure(encoding="utf-8")

pages = {}
for line in open(os.path.join(src, "pages.tsv"), encoding="utf-8"):
    p = line.rstrip("\n").split("\t")
    pages[p[0]] = p
leads = {}
for line in open(os.path.join(src, "leads.tsv"), encoding="utf-8"):
    pid, lead = line.rstrip("\n").split("\t", 1)
    leads[pid] = lead
links = {}
for line in open(os.path.join(src, "links.tsv"), encoding="utf-8"):
    p = line.rstrip("\n").split("\t")
    links[p[0]] = p[1:]

random.seed(6)
ids = [i for i in pages if (not leads[i]) == only_nolead and (only_nolead or not pages[i][3])]
for pid in random.sample(ids, min(n, len(ids))):
    p = pages[pid]
    ls = links.get(pid, [])
    print("== %s  [%s байт; %s; ссылок L%s B%s X%s T%s R%s; шаблоны: %s]" % (p[1], p[2], p[3] or "-", p[4], p[5], p[6], p[7], p[8], p[10]))
    print("   " + leads[pid][:600])
    for w in "LT":
        print("   %s: %s" % (w, "; ".join(x[1:] for x in ls if x[0] == w)[:400]))
    print()
