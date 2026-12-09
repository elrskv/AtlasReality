"""Probe 024: does closeness of meaning (embedding vectors of probe 011) order the candidates of a knowledge
closer to the AI's choice than the rule of probe 018?

Usage: python -I measure_sim.py <dir of probe 018 measure.py> <cand.tsv> <cand_sim.tsv> <out_0.tsv> [<out_1.tsv> ...]
  cand.tsv      the candidates of probe 018 (data/probe_ways/cand.tsv)
  cand_sim.tsv  from_id, to_id, cosine similarity of the small model (e5-small), of the big one (USER-bge-m3)
  out_N.tsv     the AI's choice of probe 018 (7 per knowledge)
Reuses the loading, the metrics and the rule of probe 018. Pure Python, no packages, one-off code.
"""
import sys

import types

# measure.py of probe 018 runs main() at import; load its functions without that last call
m = types.ModuleType('measure')
_src = open(sys.argv[1] + '/measure.py', encoding='utf-8').read()
exec(compile(_src[:_src.rindex('main()')], 'measure.py', 'exec'), m.__dict__)

rows, picked, unknown = m.load(sys.argv[2], sys.argv[4:])
sim = {}
for line in open(sys.argv[3], encoding='utf-8'):
    f = line.rstrip('\n').split('\t')
    sim[(int(f[0]), int(f[1]))] = (float(f[2]), float(f[3]))
for r in rows:
    r['e5'], r['big'] = sim[(r['src'], r['to'])]
groups = m.group(rows)
print('sources', len(groups), 'candidates', len(rows), 'chosen', sum(r['y'] for r in rows), 'titles not found', len(unknown))


def with_sim(key):
    def feat(r):
        f = m.features_kind(r)
        f.append(r[key])
        return f
    return feat


ways = [
    ('service now (probe 017)', m.s_service),
    ('rule of probe 018 (first_ways)', m.s_rule),
    ('only meaning: small model', lambda r: r['e5']),
    ('only meaning: big model', lambda r: r['big']),
    ('rule + 10 x big model', lambda r: m.s_rule(r) + 10 * r['big']),
    ('rule + 20 x big model', lambda r: m.s_rule(r) + 20 * r['big']),
    ('fit: rule features + kind, held out', m.cross_validated(groups, m.features_kind)),
    ('fit: + small model, held out', m.cross_validated(groups, with_sim('e5'))),
    ('fit: + big model, held out', m.cross_validated(groups, with_sim('big'))),
]
table = []
for title, score in ways:
    p3, hit3, first, r12 = m.metrics(groups, score)
    table.append([title, '%.0f%%' % p3, '%.0f%%' % hit3, '%.0f%%' % first, '%.0f%%' % r12])
m.show('order of the candidates against the AI choice', table,
       ['way', 'of first 3 chosen', 'at least one of 3', 'first chosen', 'of 7 chosen in first 12'])

for key in ('e5', 'big'):
    ch = [r[key] for r in rows if r['y']]
    no = [r[key] for r in rows if not r['y']]
    print('%s: mean similarity chosen %.3f, not chosen %.3f' % (key, sum(ch) / len(ch), sum(no) / len(no)))
    # probability that a chosen candidate is closer in meaning than a not chosen one of the same source (AUC)
    win = tot = 0
    for rs in groups.values():
        a = [r[key] for r in rs if r['y']]
        b = [r[key] for r in rs if not r['y']]
        for x in a:
            for y in b:
                win += 1 if x > y else 0.5 if x == y else 0
                tot += 1
    print('%s: AUC within a source %.3f' % (key, win / tot))
print('base share of chosen: %.1f%%' % (100 * sum(r['y'] for r in rows) / len(rows)))
