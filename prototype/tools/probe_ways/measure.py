"""Probe 018: which candidates to show first. Compares ways of ordering the candidates of a knowledge
against the choice the AI makes when it writes a card.

Usage: python -I measure.py <cand.tsv> <out_0.tsv> [<out_1.tsv> ...]
  cand.tsv  from_id, to_id, kind of the source, kind of the target, place, clicks, mutual, inbound, text bytes, title
  out_N.tsv from_id, title of a chosen candidate (7 per source, written by the AI)
Pure Python, no packages. One-off code.
"""
import math
import random
import sys
from collections import defaultdict

KINDS = ['concept', 'person', 'place', 'natural_object', 'organization', 'event', 'work', 'artifact', 'overview', 'fictional', 'none']


def load(cand_path, pick_paths):
    rows = []
    by_title = {}
    for line in open(cand_path, encoding='utf-8'):
        f = line.rstrip('\n').split('\t')
        r = dict(src=int(f[0]), to=int(f[1]), skind=f[2], kind=f[3] if f[3] in KINDS else 'none', place=int(f[4]), clicks=int(f[5]),
                 mutual=int(f[6]), inbound=int(f[7]), size=int(f[8]), title=f[9], y=0)
        rows.append(r)
        by_title[(r['src'], r['title'])] = r
    picked, unknown = defaultdict(int), []
    for p in pick_paths:
        for line in open(p, encoding='utf-8'):
            f = line.rstrip('\n').split('\t')
            if len(f) < 2 or not f[0].strip().isdigit():
                continue
            key = (int(f[0]), f[1].strip())
            if key in by_title:
                if not by_title[key]['y']:
                    by_title[key]['y'] = 1
                    picked[key[0]] += 1
            else:
                unknown.append(key)
    return rows, picked, unknown


def group(rows):
    g = defaultdict(list)
    for r in rows:
        g[r['src']].append(r)
    return g


# ---------- ways of ordering: each returns a score, the higher the earlier ----------

def s_service(r):  # what the service of probe 017 does now
    return 3 * r['mutual'] + {1: 2, 3: 1}.get(r['place'], 0.5) + math.log(1 + r['clicks'])


def s_clicks(r):
    return math.log(1 + r['clicks'])


def s_place(r):
    return {1: 2, 3: 1}.get(r['place'], 0.5)


def s_mutual(r):
    return r['mutual']


def features(r):
    f = [1.0, r['mutual'], 1.0 if r['place'] == 1 else 0.0, 1.0 if r['place'] == 2 else 0.0, math.log(1 + r['clicks']),
         math.log(1 + r['inbound']), math.log(1 + r['size'])]
    return f


def features_kind(r):
    f = features(r)
    f.append(1.0 if r['kind'] == r['skind'] else 0.0)
    f.extend(1.0 if r['kind'] == k else 0.0 for k in KINDS[:-1])
    return f


NAMES = ['const', 'mutual', 'in the lead', 'in an infobox', 'ln(1+clicks)', 'ln(1+inbound)', 'ln(1+size)']
NAMES_KIND = NAMES + ['same kind as the source'] + ['target: ' + k for k in KINDS[:-1]]


def fit(rows, feat, steps=400, lr=0.5, l2=0.001):
    xs = [feat(r) for r in rows]
    ys = [r['y'] for r in rows]
    n, m = len(xs), len(xs[0])
    mean = [sum(x[j] for x in xs) / n for j in range(m)]
    sd = [math.sqrt(sum((x[j] - mean[j]) ** 2 for x in xs) / n) or 1.0 for j in range(m)]
    mean[0], sd[0] = 0.0, 1.0
    zs = [[(x[j] - mean[j]) / sd[j] for j in range(m)] for x in xs]
    w = [0.0] * m
    for _ in range(steps):
        grad = [0.0] * m
        for z, y in zip(zs, ys):
            p = 1 / (1 + math.exp(-sum(a * b for a, b in zip(w, z))))
            d = p - y
            for j in range(m):
                grad[j] += d * z[j]
        for j in range(m):
            w[j] -= lr * (grad[j] / n + (l2 * w[j] if j else 0))
    raw = [w[j] / sd[j] for j in range(m)]
    raw[0] = w[0] - sum(w[j] * mean[j] / sd[j] for j in range(1, m))
    return raw


def metrics(groups, score):
    p3 = hit3 = r12 = first = 0.0
    for src, rs in groups.items():
        order = score.order(rs) if hasattr(score, 'order') else sorted(rs, key=lambda r: (-score(r), r['to']))
        total = sum(r['y'] for r in rs) or 1
        top3 = sum(r['y'] for r in order[:3])
        p3 += top3 / 3
        hit3 += 1 if top3 else 0
        first += order[0]['y']
        r12 += sum(r['y'] for r in order[:12]) / total
    n = len(groups)
    return 100 * p3 / n, 100 * hit3 / n, 100 * first / n, 100 * r12 / n


def cross_validated(groups, feat, folds=6):
    srcs = sorted(groups)
    random.Random(18).shuffle(srcs)
    scores = {}
    for i in range(folds):
        test = set(srcs[i::folds])
        train = [r for s in srcs if s not in test for r in groups[s]]
        w = fit(train, feat)
        for s in test:
            for r in groups[s]:
                scores[(r['src'], r['to'])] = sum(a * b for a, b in zip(w, feat(r)))
    return lambda r: scores[(r['src'], r['to'])]


def s_rule(r):
    """The proposed rule: the order of the service plus the kind of the target. Rounded fitted weights; the same in SQL (first_ways.sql)."""
    s = 3.0 * r['mutual'] + {1: 3.0, 3: 1.0}.get(r['place'], 0.0) + math.log(1 + r['clicks'])
    s += {'place': -2.0, 'overview': -3.0, 'person': -1.0, 'natural_object': 1.0, 'concept': 0.5}.get(r['kind'], 0.0)
    return s


def spread(score, most):
    """Order by the score, but among the first three no more than `most` targets of one kind."""
    def order(rs):
        rest = sorted(rs, key=lambda r: (-score(r), r['to']))
        head, seen = [], defaultdict(int)
        for r in list(rest):
            if len(head) == 3:
                break
            if seen[r['kind']] < most:
                head.append(r)
                seen[r['kind']] += 1
                rest.remove(r)
        return head + rest
    return order


def show(title, table, head):
    print()
    print('=== ' + title)
    widths = [max(len(str(x)) for x in col) for col in zip(head, *table)]
    for row in [head] + table:
        print('  '.join(str(x).ljust(w) for x, w in zip(row, widths)))


def main():
    rows, picked, unknown = load(sys.argv[1], sys.argv[2:])
    groups = group(rows)
    print('sources', len(groups), 'candidates', len(rows), 'chosen', sum(r['y'] for r in rows), 'titles not found', len(unknown))
    print('sources with a number of chosen other than 7:', sum(1 for s in groups if picked[s] != 7))
    base = sum(r['y'] for r in rows) / len(rows)

    def rate(title, key, order=None):
        agg = defaultdict(lambda: [0, 0])
        for r in rows:
            a = agg[key(r)]
            a[0] += 1
            a[1] += r['y']
        keys = order or sorted(agg, key=lambda k: -agg[k][0])
        show(title, [[k, agg[k][0], agg[k][1], '%.1f' % (100 * agg[k][1] / agg[k][0]), '%.2f' % (agg[k][1] / agg[k][0] / base)]
                     for k in keys if agg[k][0]], ['', 'candidates', 'chosen', 'chosen %', 'lift'])

    print('share of chosen among all candidates: %.1f%%' % (100 * base))
    rate('place of the link', lambda r: {1: '1 lead', 2: '2 infobox or template', 3: '3 body'}[r['place']])
    rate('the target links back', lambda r: 'mutual' if r['mutual'] else 'one way')
    rate('reader transitions per month', lambda r: 'none (<10)' if not r['clicks'] else '10-99' if r['clicks'] < 100 else '100-999' if r['clicks'] < 1000 else '1000+',
         ['none (<10)', '10-99', '100-999', '1000+'])
    rate('inbound links of the target', lambda r: '<100' if r['inbound'] < 100 else '100-999' if r['inbound'] < 1000 else '1000-9999' if r['inbound'] < 10000 else '10000+',
         ['<100', '100-999', '1000-9999', '10000+'])
    rate('kind of the target', lambda r: r['kind'])
    rate('kind of the target, the source is a concept', lambda r: r['kind'] if r['skind'] == 'concept' else None,
         [k for k in KINDS])
    rate('kind of the target, the source is not a concept', lambda r: r['kind'] if r['skind'] != 'concept' else None,
         [k for k in KINDS])
    rate('same kind as the source', lambda r: 'same' if r['kind'] == r['skind'] else 'other')

    rnd = random.Random(1)
    noise = {(r['src'], r['to']): rnd.random() for r in rows}
    ways = [('random order', lambda r: noise[(r['src'], r['to'])]),
            ('only: the target links back', s_mutual),
            ('only: place of the link', s_place),
            ('only: reader transitions', s_clicks),
            ('the service now (mutual, place, transitions)', s_service),
            ('fitted, without the kind (6 folds)', cross_validated(groups, features)),
            ('fitted, with the kind (6 folds)', cross_validated(groups, features_kind)),
            ('the proposed rule', s_rule)]
    for most in (2, 1):
        f = lambda r: s_rule(r)
        f.order = spread(s_rule, most)
        ways.append(('the proposed rule, at most %d of one kind in the first three' % most, f))
    table = [[name] + ['%.0f' % v for v in metrics(groups, sc)] for name, sc in ways]
    show('ways of ordering: how they match the choice of the AI', table,
         ['way', 'top 3 chosen %', 'at least one of 3 %', 'the first is chosen %', 'chosen found in top 12 %'])

    for name, gsel in [('sources that are concepts', lambda s: groups[s][0]['skind'] == 'concept'),
                       ('sources of other kinds', lambda s: groups[s][0]['skind'] != 'concept')]:
        sub = {s: groups[s] for s in groups if gsel(s)}
        table = [[n] + ['%.0f' % v for v in metrics(sub, sc)] for n, sc in ways[4:]]
        show(name + ' (%d)' % len(sub), table, ['way', 'top 3 chosen %', 'at least one of 3 %', 'the first is chosen %', 'chosen found in top 12 %'])

    w = fit(rows, features_kind)
    show('fitted weights on all sources, with the kind', [[n, '%.2f' % v] for n, v in zip(NAMES_KIND, w)], ['feature', 'weight'])

    print()
    print('=== the first three by the service now and by the proposed rule (x = chosen by the AI)')
    for src in sorted(groups, key=lambda s: groups[s][0]['skind'] + str(s)):
        rs = groups[src]
        a = sorted(rs, key=lambda r: (-s_service(r), r['to']))[:3]
        b = sorted(rs, key=lambda r: (-s_rule(r), r['to']))[:3]
        fmt = lambda xs: '; '.join(('x ' if r['y'] else '. ') + r['title'] for r in xs)
        print('%d [%s, %d candidates]' % (src, rs[0]['skind'], len(rs)))
        print('   now : ' + fmt(a))
        print('   rule: ' + fmt(b))


main()
