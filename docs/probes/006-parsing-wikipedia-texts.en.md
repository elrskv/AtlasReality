# Probe 006 — parsing Wikipedia texts

- **Date:** 7 December 2026
- **Status:** done, waiting for the author's decision
- **Question:** how much time and space does parsing the Russian Wikipedia texts take on the author's PC, what comes out of them, and how much cleaner the links from the text are than the raw ones.
- **Russian:** [`006-parsing-wikipedia-texts.ru.md`](006-parsing-wikipedia-texts.ru.md). The author reads and approves the Russian version; this one mirrors it.

## What was done

Scripts: `prototype/tools/probe_text/`. Data is in `data\`, outside git. PC: i7-12700 (20 threads), 32 GB of memory.

1. `parse.py` — one pass over `ruwiki-20261201-pages-articles.xml.bz2` (6.1 GB), streaming, without unpacking to disk. For each article: title, redirect, first paragraph, categories, links. Templates are not expanded: only what is written in the article text is taken.
2. For each link the script records where it stands: introduction, main text, template (the box on the right and the like), reference section ("Примечания" (Notes), "Литература" (Literature), "Ссылки" (External links)), footnote.
3. `analyze.py` — the same filtering as in probe 004 (without disambiguation pages, lists, dates and stubs shorter than 2 KB), counting links and reconciling with reader transitions for November 2026.
4. `peek.py` — random articles for checking by eye.

Nothing was downloaded. The subscription limit was not spent.

## What turned out

### Time and volume

| What | Value |
|---|---|
| Full pass | 11.5 minutes (two runs: 698 and 688 seconds) |
| Of that, unpacking the archive | about 650 seconds — it runs in a single thread and sets the speed |
| Speed | 8.7 MB/s compressed, 51 MB/s unpacked |
| Unpacked volume | 35.2 GB, 6.4 M pages |
| Result on disk | 3.8 GB: links 2.1 GB, first paragraphs 0.8 GB, the rest 0.9 GB |
| Counting over the result | 2 minutes |

The text parsing itself, on 16 threads, keeps up with unpacking with room to spare. The analysis estimate of "3–8 hours" for texts was not confirmed: it came out at 12 minutes.

### What comes out of the texts

Comparison with the seven tables of probe 004 (those are from 2 November, the texts are from 1 December):

| What | Tables, probe 004 | Texts, probe 006 |
|---|---|---|
| Articles | 2,126,235 | 2,132,569 |
| Redirects (synonyms) | 2,886,665 | 2,891,328 |
| Disambiguation pages | 224,554 | 224,703 |
| Knowledge after filtering | 1,843,120 | 1,849,217 |
| Knowledge without synonyms | 813,885 | 818,011 |
| Categories | 546,902; half of the knowledge has up to 5 | 516,205; half has up to 3 |
| Knowledge without categories | 425 | 65,289 |
| Wikidata id | for 99.4% | **not in the texts** |

- The texts replace six tables out of seven: titles, synonyms, links, categories.
- The seventh is needed: the "article — Wikidata id" mapping exists only in the `page_props` table (59 MB). It is not on the second PC.
- There are fewer categories in the text: some are set by templates. Whether that is enough for areas was not checked.

### First paragraph

| What | Value |
|---|---|
| Knowledge without a first paragraph | 4,547 of 1.85 M (0.25%) |
| Length | half up to 173 characters, 90% up to 416 |
| Shorter than 60 characters | 55,610 (3%) |

Checked by eye, 40 random knowledge items: 35 clean, 5 with a hole where a template stood ("площадь 97,9." (area 97.9.), "род. 15 декабря 1974 года,, СССР" (born 15 December 1974,, USSR), "индийский, сочинявший тексты" (Indian, who composed texts)). What was inserted by a template is lost: the name in the original language, some dates, units of measurement.

### Links: how many and which

Links to existing articles are counted, per knowledge.

| | Raw, probe 004 | All from the text | Introduction and main text | Introduction only |
|---|---|---|---|---|
| Links | 153.7 M | 55.3 M | 47.9 M | 12.3 M |
| Outgoing: half of the knowledge has up to | 47 | 17 | 15 | 5 |
| Outgoing: every tenth has more than | 175 | 54 | 47 | 11 |
| Knowledge with a hundred or more incoming | 324,259 | 69,903 | 61,034 | 12,754 |
| Knowledge with a thousand or more incoming | 7,798 | 4,858 | 4,098 | 899 |
| Knowledge without incoming | 25,804 | 67,360 | 102,980 | 773,693 |
| Most incoming | 457,106 | 209,475 | 185,803 | 155,548 |

- **Two thirds of the raw links are not from the text.** They are set by templates: navigation blocks, service marks.
- The junk at the top is gone. It was: "Россия" (Russia), "Часовой пояс" (Time zone), "Wayback Machine", "VIAF", "Почтовый индекс" (Postal code). Now: "Россия" (Russia), "СССР" (USSR), "США" (USA), "Москва" (Moscow), "Франция" (France), "Великая Отечественная война" (Great Patriotic War).
- **Hub articles remain.** 186 thousand articles link to "Россия" (Russia); the top includes "Футбол" (Football), "Всероссийская перепись населения (2002)" (All-Russian population census (2002)), "Уровень моря" (Sea level). This is no longer template noise but links that are too general. Cleaning by text does not remove them.
- 5.9 M links from the text lead to nonexistent articles or service pages.
- The introduction alone is too little: 42% of the knowledge is left with no incoming links.

### Links and reader transitions

The transitions file has 2.78 M "article → article" pairs and 152.7 M transitions per month. A pair enters the file if it was followed 10 times or more.

A "busy article" below is one from which readers followed links a thousand times or more in a month. There are 28,727 of them.

| Where the link stands | Links | Share of all transitions | In busy articles, readers follow |
|---|---|---|---|
| Introduction | 12.3 M | 31.7% | 60% of links |
| Main text | 35.6 M | 53.9% | 28% |
| Template in the text (infobox) | 6.0 M | 9.9% | 39% |
| Reference section | 0.3 M | 0.1% | 4% |
| Footnote | 1.1 M | 0.0% | 0.3% |
| No link in the text | — | 4.5% | — |

- **95.5% of reader transitions go through links written in the text.** The two thirds of raw links that templates set give 4.5% of transitions. Throwing them out loses almost nothing.
- What is in those 4.5%: the main page, "Фильмография…" (Filmography…) and "Список эпизодов…" (List of episodes…) from infoboxes, links to a disambiguation page.
- **Footnotes and reference sections are dead:** 1.4 M links, almost nobody follows them. They can be dropped.
- A link in the introduction is twice as "alive" as a link from the main text. Links from the infobox are in between.
- **A graph cannot be built from transitions alone.** There are transitions from 351 thousand knowledge items (19%) and they lead to 596 thousand (32%). This is a weight for busy articles, not a foundation.

### On examples

Where readers go most often and where the link stands:

| Knowledge | Links: introduction / text | First four by transitions |
|---|---|---|
| "Энтропия" (Entropy) | 22 / 45 | "Энтропия в классической термодинамике" (Entropy in classical thermodynamics), "Ось времени" (Arrow of time), "Второе начало термодинамики" (Second law of thermodynamics), "Информационная энтропия" (Information entropy) — all from the main text |
| "Чёрная дыра" (Black hole) | 29 / 192 | "Горизонт событий" (Event horizon), "Гравитационный радиус" (Gravitational radius), "M 87", "Сверхмассивная чёрная дыра" (Supermassive black hole) — all from the introduction |
| "Теорема Пифагора" (Pythagorean theorem) | 10 / 67 | "Пифагор" (Pythagoras), "Евклидова геометрия" (Euclidean geometry) — introduction; "Пифагорова тройка" (Pythagorean triple) — text; "Прямоугольный треугольник" (Right triangle) — introduction |
| "Пушкин" (Pushkin) | 16 / 749 | "Ганнибал, Абрам Петрович" (Gannibal, Abram Petrovich), mother, father, wife — all from the main text; in the introduction — "Поэт" (Poet), "Проза" (Prose), "Журналист" (Journalist) |

The introduction is not good everywhere: for "Энтропия" (Entropy) and "Пушкин" (Pushkin) the best neighbours stand in the main text. The introduction also has noise: "29 декабря" (29 December), "1915 год в науке" (1915 in science) for "Чёрная дыра" (Black hole).

## What is visible

- Parsing the texts takes minutes, not hours. Repeating it once a month with a new dump is not a problem.
- The answer to "which cleaning is better": these are not three options to choose from but three layers.
  1. Take links from the text, not the raw ones: template noise goes away, links are three times fewer.
  2. Drop footnotes and reference sections; keep the place of the link as an attribute.
  3. Reader transitions — a weight wherever they exist.
- Hub articles ("Россия" (Russia), "США" (USA)) remain with any cleaning by place. A separate penalty or AI selection is needed.
- There are still many candidates for the AI: half of the knowledge has up to 15 links, every tenth more than 47.
- The first paragraph works as a description of a knowledge. Wikidata gives a description only for half of the knowledge (probe 005).

## What the probe did not show

- Nobody looked at the neighbours through the author's eyes. That reader transitions measure closeness of meaning is an assumption.
- Which penalty for hub articles works.
- What is lost together with the links from navigation blocks. By transitions — little; by meaning — not checked.
- Whether categories from the text are enough for areas.
- Parsing Wikidata. Unpacking runs at 8.7 MB/s; for a 43.8 GB file that is at least an hour and a half. An estimate, not a measurement.
- Loading into PostgreSQL and the size of the database.
- Data from infoboxes: dates, numbers, coordinates. Templates were not expanded.

## What goes into the model

Everything below is the assistant's hypothesis.

- Neighbour candidates are links from the article text. Each stores its place: introduction, main text, infobox.
- Links from footnotes and reference sections are not loaded.
- The number of reader transitions is an optional weight of a link candidate.
- The article's first paragraph is stored as the description of the knowledge, with the source marked.
- Import is a streaming pass over the dump without unpacking to disk.
