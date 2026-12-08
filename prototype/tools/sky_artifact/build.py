"""The sky of probe 017 as an artifact page: the page of the service plus a snapshot of the data around the asked questions.

The service page talks to /api/. An artifact has no service, so the build puts shim.js in front of the page code: it answers
those requests from seed.json, asks Claude of the person who opened the page for a question or a card (capability "sample"
of the artifact) and keeps what is new in the browser. Nothing is written to the base: the build only sends GET requests
to the service.

Usage: python -I build.py <service page index.html> <out dir> [service url] [depth] [cap]
  depth  how many flights away from the stars of the questions a star can still be entered (2 by default)
  cap    the most stars that can be entered (a guard for the size of the file)
  out dir gets index.html and seed.json; publish both as one artifact.
The snapshot holds the author's questions and cards: keep the out dir out of git (data/ is ignored).
Pure Python, no packages. One-off code.
"""
import datetime
import json
import os
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

PAGE, OUT = sys.argv[1], sys.argv[2]
SERVICE = sys.argv[3] if len(sys.argv) > 3 else 'http://127.0.0.1:5080'
DEPTH = int(sys.argv[4]) if len(sys.argv) > 4 else 2
BUDGET = int(sys.argv[5]) if len(sys.argv) > 5 else 8000
LITE_LEAD = 140   # the lead of a star nobody can enter is only a caption


def get(path):
    try:
        with urllib.request.urlopen(SERVICE + path, timeout=60) as r:
            return json.loads(r.read().decode('utf-8'))
    except Exception as e:  # a star that fails stays on the edge of the snapshot
        return {'error': str(e)}


def neighbours(n):
    return [x[0] for x in n['ai']] + list(n['c'])


def shown(n):
    """Everything a star names: its neighbours and the area nodes of its card (those are kept, but not crawled)."""
    return neighbours(n) + [x[0] for x in n.get('an', [])]


def crawl():
    seed = get('/api/seed')
    full = {int(k): n for k, n in seed['nodes'].items() if not n.get('lite')}
    lite = {int(k): n for k, n in seed['nodes'].items() if n.get('lite')}
    core = sorted(full)
    alias, depth_of = {}, {k: 0 for k in full}
    level, depth = [k for k in lite], 1
    while level and depth <= DEPTH and len(full) < BUDGET:
        level = [k for k in dict.fromkeys(level) if k not in full][:BUDGET - len(full)]
        with ThreadPoolExecutor(6) as pool:
            answers = list(pool.map(lambda k: get('/api/seed/node/%d' % k), level))
        nxt = []
        for asked, d in zip(level, answers):
            if 'nodes' not in d:
                continue
            if d['id'] != asked:
                alias[asked] = d['id']
            for k, n in d['nodes'].items():
                k = int(k)
                if n.get('lite'):
                    lite.setdefault(k, n)
                elif k not in full:
                    full[k] = n
                    depth_of[k] = depth
                    nxt.extend(neighbours(n))
        print('depth %d: asked %d, full stars now %d' % (depth, len(level), len(full)))
        level, depth = nxt, depth + 1
    edge = {k: [n['t'], n['lead'][:LITE_LEAD] + ('…' if len(n['lead']) > LITE_LEAD else ''), n['i'], n.get('ar', [])] for k, n in lite.items() if k not in full}
    used = {k for n in full.values() for k in shown(n)}
    edge = {k: v for k, v in edge.items() if k in used}
    by_depth = {}
    for d in depth_of.values():
        by_depth[d] = by_depth.get(d, 0) + 1
    print('full stars by depth:', sorted(by_depth.items()), ' stars on the edge:', len(edge))
    return {'questions': seed['questions'], 'visited': seed['visited'], 'extra': seed['extra'], 'core': core,
            'full': full, 'lite': edge, 'alias': alias}


def once(text, old, new):
    assert text.count(old) == 1, ('the service page changed, the build must be looked at', old[:60], text.count(old))
    return text.replace(old, new)


def page(snapshot):
    t = open(PAGE, encoding='utf-8').read()
    shim = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shim.js'), encoding='utf-8').read()
    day = datetime.date.today().strftime('%d.%m.%Y')
    stars, edge = len(snapshot['full']), len(snapshot['lite'])
    t = once(t, '<title>Atlas</title>', '<title>Атлас: небо, снимок</title>')
    t, n = re.subn(r'<meta name="claude:search" content="[^"]*">',
                   '<meta name="claude:search" content="Атлас знаний: трёхмерное звёздное небо, где каждый вопрос - созвездие из знаний. '
                   'Игрок задаёт вопрос, летит от звезды к звезде, читает и сворачивает в сторону. Это снимок неба сервиса: данные базы застывшие, '
                   'ответы и карточки пишет Claude того, кто открыл страницу. Тёмная космическая игра-исследование на three.js.">', t)
    assert n == 1, 'the search tag of the page changed'
    t = once(t, '<script>\n// Probe 017: the sky of probe 015', '<script>\n' + shim + '</script>\n<script>\n// Probe 017: the sky of probe 015')
    # a new question: the service page reloads itself; a page inside claude.ai takes the new sky in place
    t = once(t, 'location.hash = "q" + d.id; location.reload(); })',
             'asking = false; return fetch("/api/seed").then((r) => r.json()).then((s) => { '
             'Object.entries(s.nodes).forEach(([k, n]) => { const old = SEED.nodes[k]; if (!old || (old.lite && !n.lite)) SEED.nodes[k] = n; }); '
             'SEED.questions = s.questions.filter((q) => q.steps.length); const qi = SEED.questions.findIndex((q) => q.id === d.id); '
             'closeModal(); render(); G && G.rebuild(false); if (qi >= 0) { openQ(qi); openAnswer(qi); } }); })')
    t = once(t, 'toast("Сервис не ответил: знание не загрузилось")', 'toast("Этой звезды в странице нет")')
    t = once(t, 'if (!n.lite) h += `<div class="nums">', 'if (!n.lite && !n.thin) h += `<div class="nums">')
    t = once(t, 'Статьи в Википедии об этом знании нет, карточки ИИ ещё нет.', 'В снимке базы этого знания нет, карточки ИИ ещё нет.')
    t = once(t, 'ответ и маршрут: создано ИИ, названия сверены с базой', 'ответ и маршрут: создано ИИ, названия сверены с базой или со снимком')
    t = once(t, 'Проба 017 · небо на сервисе', 'Проба 017 · небо, снимок от ' + day)
    t, n = re.subn(r'<p class="fine">Данные живые[^<]*</p>',
                   '<p class="fine">Это снимок от %s: %d знаний вокруг заданных вопросов из базы на 1,85 млн, ещё %d — на краю, у них только название и начало статьи. '
                   'Ответы и карточки пишет Claude по подписке того, кто открыл страницу; названия сверяются со снимком, а не с базой. '
                   'Новые вопросы, карточки и след хранятся только в этом браузере и в базу не попадают. '
                   'Содержимое создано ИИ и никем не перепроверено.</p>' % (day, stars, edge), t)
    assert n == 1, 'the fine print of the page changed'
    return t


def main():
    snapshot = crawl()
    body = json.dumps(snapshot, ensure_ascii=False, separators=(',', ':'))
    open(OUT + '/seed.json', 'w', encoding='utf-8', newline='\n').write(body)
    open(OUT + '/index.html', 'w', encoding='utf-8', newline='\n').write(page(snapshot))
    print('seed.json %.1f MB, questions %d, cards %d' % (len(body.encode('utf-8')) / 1e6, len(snapshot['questions']),
                                                         sum(1 for n in snapshot['full'].values() if n.get('card'))))


main()
