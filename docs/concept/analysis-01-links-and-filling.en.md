# Analysis 01 — link kinds, areas, filling

- **Date:** 30 November 2026
- **Status:** the assistant's analysis, requested by the author. From it the author accepted the three layers of links and knowledge identity into spec 001 (30 November 2026, discussion 2); the rest is hypothesis **[H]**
- **Occasion:** the author's remarks on concept v0.3: "проанализируй поглубже виды связей. возможно нам нужна архитектура сразу более крутая" (analyse link kinds more deeply; maybe we need a more powerful architecture from the start); "областей знаний — неограниченно. нам все еще надо придумать как наполнить быстро базу данных" (there are unlimited areas of knowledge; we still need to work out how to fill the database quickly)
- **Russian:** [`analysis-01-links-and-filling.ru.md`](analysis-01-links-and-filling.ru.md). The author reads and approves the Russian version; this one mirrors it.

## 1. What the PoC showed about the eight link kinds

The 18 PoC cards contain 233 links. The model chose the kind from a closed list of eight items.

| Kind | Links |
|---|---|
| "объясняется через" (explained through) | 53 |
| "требует понимания" (requires understanding) | 44 |
| "применяется в" (applied in) | 40 |
| "делает возможным" (makes possible) | 36 |
| "вызывает" (causes) | 26 |
| "часть чего-то" (part of something) | 15 |
| "предшествует" (precedes) | 10 |
| "вид чего-то" (kind of something) | 9 |

The list does not fit. When the needed kind is missing, the model takes the nearest one, and the link comes out false. Examples from the cards:

- "Рэлеевское рассеяние" (Rayleigh scattering) → "требует понимания" (requires understanding) → "Лорд Рэлей" (Lord Rayleigh). What it should be: discovered by him.
- "Рэлеевское рассеяние" (Rayleigh scattering) → "часть" (part) → "Рассеяние Ми" (Mie scattering). What it should be: a limiting case.
- "Монета" (Coin) → "требует понимания" (requires understanding) → "Лидия" (Lydia). What it should be: the place of origin.
- "Монета" (Coin) → "применяется в" (applied in) → "Закон Архимеда" (Archimedes' principle). The direction is reversed.
- "Сновидение" (Dream) → "делает возможным" (makes possible) → "Кошмар" (Nightmare). What it should be: a nightmare is a kind of dream.

What the list has no place for at all: who discovered it, where and when it arose, analogy, opposite, contradiction, special case, what it is measured by, example.

## 2. Four weak points of a flat list

1. **The list is closed.** Any new link kind means a code change and relabelling.
2. **No direction.** "A is part of B" read from the other side is "B consists of A". There is no reverse label now.
3. **A link is just a pair.** But by the author's decision a link has an epistemic status and a verification step. So a link is a record of its own, with text, status and source.
4. **No context.** "Mass is constant" is true in classical mechanics and false in the theory of relativity. The author has talked about paradigms since the first version.

## 3. Proposal: three layers instead of one list

| Layer | What it is | How many | Who sets it |
|---|---|---|---|
| Family | The broad meaning of a link. Orbits and filters are built on it | 6, a closed list | we do; changes rarely |
| Kind | The exact relation, with a direct and a reverse label | an open list, growing | the AI proposes; new ones accumulate and are merged |
| Claim | The text of this particular link, its status, verification, source, context | each link has its own | the AI writes; verification refines |

Families:

| Family | Example kinds |
|---|---|
| Structure | kind of, part of, special case, example |
| Cause | causes, makes possible, hinders |
| Explanation | explained through, requires understanding, follows from |
| History | discovered by, arose where and when, precedes, influenced |
| Application | applied in, measured by what, tool for |
| Kinship and dispute | analogy, opposite, contradicts |

What this gives:

- There are never more than six orbits around a star, and the eye tells them apart. The number of kinds is still unlimited.
- The AI is not forced into a wrong kind: it can name its own, and choose the family from the six.
- Each link carries a status and verification — what the author has already approved but did not fit into the PoC.

In the database this is three PostgreSQL tables: link kinds (data, not an enumeration in code), links, claims. A graph database is not needed: with millions of links PostgreSQL copes with ordinary queries.

## 4. What matters more than link kinds: identity of knowledge

In the PoC a knowledge item is recognised by its title. "Рассеяние света" (Scattering of light) and "Светорассеяние" (Light scattering) would become two stars, and the graph would fall apart into duplicates. The bigger the database, the worse it gets.

Proposal:

- A knowledge item has its own number; titles are a separate list of synonyms.
- If the knowledge is found in Wikidata, its identifier is the main sign of identity. Probe 002: 95 of 101 are found.
- For the rest, comparison by meaning (vector search in PostgreSQL), and the AI decides whether it is the same knowledge or a new one.

This is worth putting into spec 001: changing it later will be expensive.

## 5. Areas are not a list

The author: "областей знаний — неограниченно" (there are unlimited areas of knowledge).

- An area is knowledge like any other ("Оптика" (Optics), "Нумизматика" (Numismatics)).
- A knowledge item is linked to one or several areas by an ordinary link. The intersection of areas that the author mentioned earlier comes out by itself.
- Areas are nested: Optics inside Physics ("Физика" (Physics)). The PoC's nine colours remain only as colouring of the top level.

## 6. How to fill the database fast

Writing everything through the AI is slow: 22 seconds per card, and the limit is shared with work. Ten thousand cards take weeks.

Proposal: fill in layers, from cheap to expensive.

| Layer | Source | Speed | What it gives |
|---|---|---|---|
| List of knowledge | Wikipedia "Важнейшие статьи" (Vital articles): 10,000 and 50,000 topics, already sorted by area | hours, no AI | scaffold: knowledge, areas, nesting |
| Passports | Wikidata dump | hours, no AI | number, Russian title, description, synonyms, type, people and dates |
| Raw links | Links between Wikipedia articles | hours, no AI | millions of links with no kind: "упоминает" (mentions) |
| Link kind and text | Claude via the subscription | 22 s per knowledge item | only where the author has been |

Then the route for a question is built on a ready scaffold, stars are not duplicated, and the AI is spent only on what has been traversed.

Not checked: exact sizes of the lists, the share of topics with Russian titles, the volume of the dumps, the quality of raw links. Probe 004 on one area is needed.

Fallback: a local model on the RTX 3080 labels link kinds for free, marked "создано локальной моделью" (created by a local model). Quality is unknown.

## 7. What this means for the architecture

- One .NET service and PostgreSQL remain. A "more powerful" architecture is the data model, not new technologies.
- One thing is added: vector search in PostgreSQL for the identity of knowledge.
- Dump import is a separate program, not part of the application.
