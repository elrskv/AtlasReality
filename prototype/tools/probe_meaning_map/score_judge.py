"""Probe 024: unblind the ratings of the judges. Mean rating and share of "2" by origin of the item:
the AI's choice among the article links (probe 018), and the nearest by meaning that the article does not link,
of the big model, of the small one, of both.

Usage: python -I score_judge.py <judge dir>   (key.json and out_*.tsv in it)
Pure Python, one-off code.
"""
import collections
import glob
import json
import sys

d = sys.argv[1]
key = json.load(open(d + '/key.json', encoding='utf-8'))
got = {}
for p in sorted(glob.glob(d + '/out_*.tsv')):
    for line in open(p, encoding='utf-8'):
        f = line.strip().split('\t')
        if len(f) == 3 and f[2] in ('0', '1', '2'):
            got[f[0] + ':' + f[1]] = int(f[2])
print('items', len(key), 'rated', len(got), 'not rated', len(set(key) - set(got)), 'unknown', len(set(got) - set(key)))

groups = {'AI, among links': lambda o: 'ai' in o,
          'meaning, big model, unlinked': lambda o: 'big' in o,
          'meaning, small model, unlinked': lambda o: 'small' in o,
          'meaning, found by both models': lambda o: 'big' in o and 'small' in o}
print('%-34s %6s %6s %6s %6s %6s' % ('origin', 'items', 'mean', '2', '1', '0'))
for name, test in groups.items():
    rs = [got[k] for k, o in key.items() if test(o) and k in got]
    c = collections.Counter(rs)
    print('%-34s %6d %6.2f %5.0f%% %5.0f%% %5.0f%%' % (name, len(rs), sum(rs) / len(rs), 100 * c[2] / len(rs), 100 * c[1] / len(rs),
                                                    100 * c[0] / len(rs)))

# per source: how many unlinked meaning neighbours rated 2 (new good ways the links do not give)
per = collections.defaultdict(int)
srcs = {k.split(':')[0] for k in key}
for k, o in key.items():
    if 'ai' not in o and got.get(k) == 2:
        per[k.split(':')[0]] += 1
print('sources with at least one unlinked neighbour rated 2: %d of %d; mean per source %.1f'
      % (sum(1 for s in srcs if per[s]), len(srcs), sum(per.values()) / len(srcs)))
