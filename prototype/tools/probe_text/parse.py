"""Проба 006: один проход по текстам русской Википедии.

Читает pages-articles.xml.bz2 потоком, на диск не распаковывает. Для каждой статьи достаёт название,
перенаправление, первый абзац, ссылки из текста (с пометкой, где ссылка стоит) и категории.
Шаблоны не раскрываются: берётся только то, что написано в тексте статьи.

Запуск: python -I prototype/tools/probe_text/parse.py <pages-articles.xml.bz2> <папка для результата> [сколько МБ сжатого входа прочитать]

Пишет в папку результата:
  pages.tsv      номер, название, размер текста, пометки, число ссылок по местам, длина первого абзаца, шаблоны в начале
  redirects.tsv  номер, название, куда ведёт
  leads.tsv      номер, первый абзац
  links.tsv      номер, затем ссылки: буква места + название цели
  cats.tsv       номер, затем категории
  parse_stats.json  время и счётчики

Места ссылок: L — вводная часть, B — основной текст, X — разделы «Примечания», «Литература», «Ссылки»,
T — внутри шаблона (карточка и прочее), R — внутри сноски.
"""
import bz2, json, os, re, sys, threading, time
from collections import Counter
from multiprocessing import Pool

CHUNK = 8 << 20
WORKERS = max(2, (os.cpu_count() or 4) - 4)

PAGE_RX = re.compile(r"<page>(.*?)</page>", re.S)
TITLE_RX = re.compile(r"<title>(.*?)</title>")
NS_RX = re.compile(r"<ns>(-?\d+)</ns>")
ID_RX = re.compile(r"<id>(\d+)</id>")
REDIR_RX = re.compile(r'<redirect title="(.*?)"\s*/>')
TEXT_RX = re.compile(r'<text\b([^>]*)>(.*?)</text>', re.S)
BYTES_RX = re.compile(r'bytes="(\d+)"')

COMMENT_RX = re.compile(r"<!--.*?-->", re.S)
DROP_RX = re.compile(r"<(nowiki|math|chem|source|syntaxhighlight|pre|gallery|timeline|score|imagemap|graph|mapframe)\b[^>]*?>.*?</\1\s*>", re.S | re.I)
REF_RX = re.compile(r"<ref\b[^>]*?(?<!/)>(.*?)</ref\s*>", re.S | re.I)
REF_SELF_RX = re.compile(r"<ref\b[^>]*?/>", re.I)
SIMPLE_LINK_RX = re.compile(r"\[\[([^\[\]|{}\n]+)(?:\|[^\[\]]*)?\]\]")
TOKEN_RX = re.compile(r"\{\{|\}\}|\[\[|\]\]|^[ :]*\{\||^[ ]*\|\}(?!\})|^={2,6}[^\n]*?={2,6}[ \t]*$", re.M)
TAG_RX = re.compile(r"</?[a-zA-Z][^>]*>")
EXT_LINK_RX = re.compile(r"\[(?:https?:)?//\S+\s*([^\]]*)\]")
EMPTY_PAR_RX = re.compile(r"\(\s*[;,:—–-]*\s*\)")
PAR_OPEN_RX = re.compile(r"\(\s*(?:[,;]\s*)+")
PAR_CLOSE_RX = re.compile(r"(?:\s*[,;])+\s*\)")
PARA_RX = re.compile(r"\n\s*\n")
WS_RX = re.compile(r"\s+")

MEDIA = {"файл", "file", "изображение", "image", "media", "медиа"}
CATEGORY = {"категория", "category", "к"}
REF_SECTIONS = ("примечани", "литератур", "ссылки", "источник", "библиограф", "сноски")
# «Однофамильцы» и «Тёзки» сюда не входят: это пометки в обычных статьях о людях
DISAMBIG = ("неоднозначность", "многозначность", "disambig", "список однофамильцев", "список полных тёзок", "список тёзок")
RANK = {"L": 5, "B": 4, "X": 3, "T": 2, "R": 1}


def unxml(s):
    return s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"').replace("&amp;", "&")


def norm(t):
    """Название цели ссылки в том виде, как оно записано в названиях страниц; None — ссылка не на статью."""
    t = t.split("#", 1)[0].replace("_", " ").replace(" ", " ").strip()
    if t.startswith(":"):
        t = t[1:].lstrip()
    if not t or "\n" in t or len(t) > 255:
        return None
    t = " ".join(t.split())
    return t[0].upper() + t[1:]


def tpl_name(text, pos):
    seg = text[pos:pos + 80]
    for i, ch in enumerate(seg):
        if ch in "|}\n<{[":
            seg = seg[:i]
            break
    seg = seg.replace("_", " ").strip()
    if not seg or seg[0] == "#" or ":" in seg:
        return None
    return seg[0].upper() + seg[1:]


def lead_paragraph(s):
    s = TAG_RX.sub("", s).replace("'''", "").replace("''", "").replace("&nbsp;", " ").replace(" ", " ")
    s = EXT_LINK_RX.sub(r"\1", s)
    for par in PARA_RX.split(s):
        par = par.strip()
        if not par or par[0] in "*#:;|!{}=_[":
            continue
        par = WS_RX.sub(" ", par)
        par = PAR_OPEN_RX.sub("(", PAR_CLOSE_RX.sub(")", par))  # запятые, оставшиеся от вырезанных шаблонов
        par = EMPTY_PAR_RX.sub("", par)
        par = par.replace(" ,", ",").replace(" .", ".").replace("  ", " ").strip()
        if sum(ch.isalpha() for ch in par[:40]) >= 3:
            return par
    return ""


def article(text):
    """Вернуть (ссылки {цель: место}, категории, первый абзац, шаблоны в начале, все шаблоны, неоднозначность)."""
    links, cats, ref_links = {}, [], []

    def put(target, where):
        t = norm(target)
        if t is None:
            return None
        head = t.split(":", 1)[0].lower() if ":" in t else ""
        if head in MEDIA:
            return "media"
        if head in CATEGORY:
            c = t.split(":", 1)[1].strip()
            if c:
                cats.append(c[0].upper() + c[1:])
            return "cat"
        if RANK[where] > RANK.get(links.get(t), 0):
            links[t] = where
        return "link"

    def ref(m):
        ref_links.extend(x.group(1) for x in SIMPLE_LINK_RX.finditer(m.group(1)))
        return ""

    text = COMMENT_RX.sub("", text)
    text = DROP_RX.sub("", text)
    text = REF_RX.sub(ref, text)
    text = REF_SELF_RX.sub("", text)

    out, stack, templates, lead_tpl = [], [], set(), []
    tdepth = table = 0
    in_lead, ref_section, last = True, False, 0
    for m in TOKEN_RX.finditer(text):
        tok, start = m.group(), m.start()
        if in_lead and not tdepth and not table and not stack:
            out.append(text[last:start])
        if tok == "{{":
            name = tpl_name(text, m.end())
            if name:
                templates.add(name)
                if in_lead and not tdepth and len(lead_tpl) < 4:
                    lead_tpl.append(name)
            tdepth += 1
        elif tok == "}}":
            if tdepth:
                tdepth -= 1
        elif tok == "[[":
            stack.append(m.end())
        elif tok == "]]":
            if stack:
                content = text[stack.pop():start]
                where = "T" if tdepth else "L" if in_lead else "X" if ref_section else "B"
                if stack and where == "L":
                    where = "B"  # подпись к картинке
                kind = put(content.split("|", 1)[0], where)
                if kind == "link" and in_lead and not tdepth and not table and not stack and "[[" not in content:
                    out.append(content.rsplit("|", 1)[-1])
        elif tok[0] == "=":
            if not tdepth:
                in_lead = False
                title = tok.strip().strip("=").strip().lower()
                ref_section = title.startswith(REF_SECTIONS)
                stack.clear()
        elif tok.endswith("{|"):
            table += 1
        else:
            if table:
                table -= 1
        last = m.end()
    if in_lead and not tdepth and not table and not stack:
        out.append(text[last:])
    for t in ref_links:
        put(t, "R")
    low = [t.lower() for t in templates]
    disambig = any(t.startswith(DISAMBIG) for t in low)
    return links, cats, lead_paragraph("".join(out)), lead_tpl, templates, disambig


def work(data):
    s = data.decode("utf-8", "replace")
    pages, redirs, leads, links_out, cats_out = [], [], [], [], []
    cnt, tpl = Counter(), Counter()
    for pm in PAGE_RX.finditer(s):
        page = pm.group(1)
        ns = NS_RX.search(page).group(1)
        cnt["страниц"] += 1
        if ns != "0":
            cnt["не статьи (другое пространство имён)"] += 1
            continue
        pid = ID_RX.search(page).group(1)
        title = unxml(TITLE_RX.search(page).group(1))
        rm = REDIR_RX.search(page)
        if rm:
            cnt["перенаправлений"] += 1
            redirs.append("%s\t%s\t%s\n" % (pid, title, unxml(rm.group(1))))
            continue
        tm = TEXT_RX.search(page)
        text = unxml(tm.group(2)) if tm else ""
        bm = BYTES_RX.search(tm.group(1)) if tm else None
        size = int(bm.group(1)) if bm else len(text.encode("utf-8"))
        links, cats, lead, lead_tpl, templates, disambig = article(text)
        by = Counter(links.values())
        cnt["статей"] += 1
        cnt["байт текста статей"] += size
        cnt["ссылок в тексте (разных целей в статье)"] += len(links)
        for k, v in by.items():
            cnt["ссылок " + k] += v
        cnt["категорий в тексте"] += len(cats)
        if not lead:
            cnt["статей без первого абзаца"] += 1
        if disambig:
            cnt["неоднозначностей"] += 1
        tpl.update(templates)
        pages.append("%s\t%s\t%d\t%s\t%d\t%d\t%d\t%d\t%d\t%d\t%s\n" % (
            pid, title, size, "D" if disambig else "", by["L"], by["B"], by["X"], by["T"], by["R"], len(lead), "|".join(lead_tpl)))
        leads.append("%s\t%s\n" % (pid, lead))
        if links:
            links_out.append(pid + "\t" + "\t".join(w + t for t, w in links.items()) + "\n")
        if cats:
            cats_out.append(pid + "\t" + "\t".join(cats) + "\n")
    return "".join(pages), "".join(redirs), "".join(leads), "".join(links_out), "".join(cats_out), cnt, tpl


def main():
    src, out_dir = sys.argv[1], sys.argv[2]
    limit = int(sys.argv[3]) << 20 if len(sys.argv) > 3 else None
    os.makedirs(out_dir, exist_ok=True)
    total = os.path.getsize(src)
    t0 = time.time()
    state = {"read_s": 0.0, "raw": 0, "pos": 0}
    sem = threading.Semaphore(WORKERS * 3)

    def chunks():
        tail = b""
        with open(src, "rb") as f, bz2.BZ2File(f) as bz:
            while True:
                t = time.time()
                piece = bz.read(CHUNK)
                state["read_s"] += time.time() - t
                if not piece:
                    break
                state["raw"] += len(piece)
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

    names = ["pages.tsv", "redirects.tsv", "leads.tsv", "links.tsv", "cats.tsv"]
    files = [open(os.path.join(out_dir, n), "w", encoding="utf-8", newline="\n") for n in names]
    cnt, tpl, n = Counter(), Counter(), 0
    with Pool(WORKERS) as pool:
        for res in pool.imap(work, chunks()):
            sem.release()
            for f, part in zip(files, res[:5]):
                f.write(part)
            cnt.update(res[5])
            tpl.update(res[6])
            n += 1
            if n % 100 == 0:
                el = time.time() - t0
                print("%5.1f%%  %6.0f с  сжатого %.1f МБ/с  развёрнутого %.0f МБ/с  статей %d" % (
                    100 * state["pos"] / total, el, state["pos"] / el / 1e6, state["raw"] / el / 1e6, cnt["статей"]), flush=True)
    for f in files:
        f.close()
    el = time.time() - t0
    stats = {
        "секунд всего": round(el), "из них на распаковку (поток чтения)": round(state["read_s"]), "потоков разбора": WORKERS,
        "прочитано сжатого, байт": state["pos"], "развёрнуто, байт": state["raw"], "вход прочитан целиком": limit is None,
        "счётчики": dict(cnt),
        "размер результата, байт": {n: os.path.getsize(os.path.join(out_dir, n)) for n in names},
        "шаблоны по числу статей": tpl.most_common(400),
    }
    json.dump(stats, open(os.path.join(out_dir, "parse_stats.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    stats["шаблоны по числу статей"] = stats["шаблоны по числу статей"][:40]
    print(json.dumps(stats, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
