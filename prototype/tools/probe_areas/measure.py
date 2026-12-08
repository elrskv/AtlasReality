"""Probe 020: how the ways of giving an article its large area match the reference labelling.

Usage: python -I measure.py <ref.tsv> <ref_area.tsv> <votes.tsv>
  ref.tsv       number, kind, title, lead
  ref_area.tsv  number, main area, second area (the reference: one pass of the AI over the title and the lead)
  votes.tsv     number, way, area, weight (made by apply.sql)
Ways: W Wikidata classes and occupations; F the same plus field statements; C categories; L links; V vectors.
Pure Python, no packages. One-off code.
"""
import sys
from collections import defaultdict, Counter

T = chr(9)


def read(path, n):
    out = []
    for line in open(path, encoding='utf-8'):
        f = line.rstrip(chr(10)).rstrip(chr(13)).split(T)
        if len(f) >= 2:
            out.append(f + [''] * (n - len(f)))
    return out


def main():
    ref = {r[0]: dict(kind=r[1], title=r[2]) for r in read(sys.argv[1], 4)}
    for r in read(sys.argv[2], 3):
        ref[r[0]].update(a1=r[1], a2=r[2])
    order = [r[0] for r in read(sys.argv[1], 4)]
    votes = defaultdict(lambda: defaultdict(dict))
    for k, way, area, w in read(sys.argv[3], 4):
        votes[way][k][area] = float(w)

    def norm(v):
        s = sum(v.values())
        return {a: w / s for a, w in v.items()} if s else {}

    def single(way):
        return lambda k: norm(votes[way].get(k, {}))

    def fallback(*ways):
        def f(k):
            for w in ways:
                v = votes[w].get(k)
                if v:
                    return norm(v)
            return {}
        return f

    def mix(weights):
        def f(k):
            out = defaultdict(float)
            for way, wt in weights.items():
                for a, w in norm(votes[way].get(k, {})).items():
                    out[a] += wt * w
            return dict(out)
        return f

    ways = [('W  Wikidata: classes, occupations, sport', single('W')),
            ('F  W plus field statements', single('F')),
            ('C  categories alone', single('C')),
            ('L  links alone', single('L')),
            ('V  vectors alone', single('V')),
            ('F, where silent - C', fallback('F', 'C')),
            ('F, where silent - V', fallback('F', 'V')),
            ('F, where silent - L', fallback('F', 'L')),
            ('F, where silent - C, then V', fallback('F', 'C', 'V')),
            ('sum: F 2, C 1, V 1, L 1', mix({'F': 2, 'C': 1, 'V': 1, 'L': 1})),
            ('sum: F 1, C 1, V 1, L 1', mix({'F': 1, 'C': 1, 'V': 1, 'L': 1})),
            ('sum: F 1, C 1, L 1 (no vectors)', mix({'F': 1, 'C': 1, 'L': 1})),
            ('sum: F 2, C 1, V 1', mix({'F': 2, 'C': 1, 'V': 1})),
            ('sum: F 2, C 1', mix({'F': 2, 'C': 1})),
            ('sum: C 1, V 1, L 1 (no labelling of classes for the article itself)', mix({'C': 1, 'V': 1, 'L': 1}))]

    def top(v):
        return sorted(v, key=lambda a: (-v[a], a))[0] if v else None

    def score(f, keys):
        have = loose = strict = 0
        for k in keys:
            p = top(f(k))
            if p is None:
                continue
            have += 1
            r = ref[k]
            loose += p in (r['a1'], r['a2'])
            strict += p == r['a1']
        n = len(keys)
        return have, loose, strict, n

    def table(title, keys):
        print()
        print('=== %s (%d articles)' % (title, len(keys)))
        print('%-72s %8s %14s %14s %12s' % ('way', 'has area', 'right of all', 'right of given', 'main = main'))
        for name, f in ways:
            have, loose, strict, n = score(f, keys)
            print('%-72s %7.0f%% %13.0f%% %13.0f%% %11.0f%%' % (name, 100 * have / n, 100 * loose / n, 100 * loose / max(have, 1), 100 * strict / n))

    table('all', order)
    kinds = sorted({ref[k]['kind'] for k in order})
    for kd in kinds:
        table('kind ' + kd, [k for k in order if ref[k]['kind'] == kd])

    best = dict(ways)['sum: F 1, C 1, V 1, L 1']
    print()
    print('=== the reference by area, and how the sum of the four ways with equal weights does on each')
    by = defaultdict(lambda: [0, 0])
    for k in order:
        r = ref[k]
        by[r['a1']][0] += 1
        by[r['a1']][1] += top(best(k)) in (r['a1'], r['a2'])
    for a, (n, ok) in sorted(by.items(), key=lambda x: -x[1][0]):
        print('%-12s %4d  right %3.0f%%' % (a, n, 100 * ok / n))

    print()
    print('=== where the sum is wrong: reference -> given')
    c = Counter()
    wrong = []
    for k in order:
        r = ref[k]
        p = top(best(k))
        if p not in (r['a1'], r['a2']):
            c[(r['a1'], p)] += 1
            wrong.append((r['kind'], r['title'], r['a1'] + ('+' + r['a2'] if r['a2'] else ''), p))
    for (a, b), n in c.most_common(15):
        print('%-12s -> %-12s %d' % (a, b, n))
    print()
    for w in sorted(wrong):
        print('  [%s] %s: reference %s, given %s' % w)

    print()
    print('=== the second area: when the reference has one, is it among the two strongest of the sum')
    n = ok = 0
    for k in order:
        r = ref[k]
        if r['a2']:
            v = best(k)
            two = sorted(v, key=lambda a: (-v[a], a))[:2]
            n += 1
            ok += r['a2'] in two and r['a1'] in two
    print('reference has a second area: %d, both among the two strongest: %d (%.0f%%)' % (n, ok, 100 * ok / max(n, 1)))


main()
