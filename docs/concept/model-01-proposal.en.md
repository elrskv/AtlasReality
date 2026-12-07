# Data model — proposal 01

- **Date:** 7 December 2026
- **Status:** the author settled the three questions at the end on 7 December 2026 (discussion 2, §28); everything else is the assistant's hypothesis
- **Stage:** 3 — data model
- **Russian:** [`model-01-proposal.ru.md`](model-01-proposal.ru.md). The author reads and approves the Russian version; this one mirrors it.

What the database stores and how the parts connect. This is not a spec and not a table schema: column names and types come later. Everything here is hypothesis, except what is marked **[D]** — the author's decisions.

## The main idea: two layers

| Layer | Where it comes from | What is in it | How it changes |
|---|---|---|---|
| Draft | Wikipedia and Wikidata dumps | Name registry, first paragraph, link candidates | Reloaded entirely with each new dump, as often as once a month |
| Author's layer | AI generation and the author's actions | Descriptions, links with a kind and a claim, questions, routes, trail | Only grows; a draft reload does not touch it |

Why this way:

- Parsing a dump takes 12 minutes (probe 006). The draft does not need to be preserved.
- What the subscription limit and the author's time were spent on must not be lost on an update.
- Reconciliation after generation **[D]** gets a clear meaning: the text in the author's layer is compared with the draft.

## The draft

**Knowledge.** One record for anything that can be named **[D]**.

- Its own id. Everything else refers to it.
- The main title.
- Kind — one of ten (probe 005) — and how it was obtained: by Wikidata class, by rule, from the AI.
- Wikidata id and Wikipedia article id. Either may be missing.
- The article's first paragraph as a ready-made description, marked "from Wikipedia".
- Where the knowledge comes from: from Wikipedia, or created along the way (see "outside the registry" below).

Disambiguation pages also go here (for example "Производная" (Derivative) — a list of several articles), as records of a special kind. Without them reconciliation cannot tell an ambiguous name from a nonexistent one.

**Name.** All names of a knowledge: the article title, redirects, Wikidata names, variants from the AI.

- A knowledge has as many as needed, one of them the main one.
- Lookup ignores case and the letter "ё". In probe 007, eleven knowledge items out of 67 were found only through synonyms.

**Link candidate.** A link from the text of one article to another.

- From which knowledge, to which.
- Place: introduction, main text, infobox. Footnotes and reference sections are not loaded (probe 006).
- Number of reader transitions per month, if available.
- A candidate has no kind and no claim: it is raw material for the AI and for route search.

## The author's layer

**Description.** A text about a knowledge, written by the AI.

- Which model, when, verification step **[D]**: created by AI → rechecked by AI.
- An old description is not erased: the new one becomes current, the earlier ones stay.

**Link.** What the AI selected or added during generation **[D]**.

- From knowledge to knowledge, with a direction.
- Family — one of six; kind — a row of the kind catalogue.
- Origin: from the article, from the AI, or from both. This is the trace of reconciliation.

**Claim.** One sentence about a link or about the knowledge itself.

- Epistemic status **[D]**: established, theory, hypothesis, interpretation.
- Verification step **[D]** and the model.

**Link kind.** A catalogue that grows.

- Direct label, reverse label, family.
- A "same as …" mark: this folds scattered wordings into one without rewriting links. In probe 007 — 73 wordings for 76 links.

**Reconciliation.** A record for every knowledge named in the generated text.

- How the AI named it, what it turned into, the outcome: confirmed, new link, ambiguity, outside the registry.
- Stored so that one can later see where the database and the AI disagree and sort it out in batches.

**Question and route.** The author's question, a short answer and an ordered list of knowledge items **[D]**.

**Trail.** Where the author went, when, and where from. In the sky, only this **[D]**.

## What happens on entering a knowledge

1. The first paragraph and the candidates are taken from the draft.
2. The AI writes the description and links: it selects from the candidates and may add its own **[D]**.
3. Reconciliation **[D]**: each named knowledge is looked up by names, without the AI.
4. Confirmed and new links are written to the author's layer. Ambiguous ones and those outside the registry wait for review.
5. A second AI pass verifies the text **[D]**.

## Size

Estimates, not measurements.

| What | Rows | Space |
|---|---|---|
| Knowledge with disambiguation pages | 2.1 M | about 1 GB with first paragraphs |
| Names | 5 M | about 1 GB with search |
| Link candidates | 54 M | 4–5 GB with search in both directions |
| Author's layer | thousands per month | negligible |

In total 6–7 GB in PostgreSQL. Nobody has tried the load.

**Measurement from probe 008:** the database is 5.8 GB, loading with indexes took 67 seconds. Knowledge is 1.0 GB, names (5.02 M) 0.9 GB, candidates (45.4 M, not 54 M: only from knowledge to knowledge) 3.9 GB.

## What the proposal does not have

- Areas. Wikipedia categories or closeness by meaning — not decided.
- Placement of stars in the sky — postponed by the author.
- Comparison by meaning (vector search). Names and synonyms are enough for now; come back to it if "outside the registry" turns out to be large.
- Game mechanics and other users.

## Three questions to the author

The author answered "yes" to all three on 7 December 2026 (discussion 2, §28).

1. **Two layers — agreed?** The draft is reloaded, the author's layer only grows. **[D] Yes.**
2. **Candidates — in the database in full?** 54 M rows, 4–5 GB. Then route search for a question can go through the whole graph. Otherwise — a file next to it, and in the database only the links of the knowledge items already visited. **[D] Yes, in full.**
3. **Knowledge "outside the registry" — create it?** I propose yes: marked "no Wikipedia article" and with no kind. Otherwise the AI cannot name what Wikipedia does not have. **[D] Yes.**

## What comes next

- Probe 008 is done: the draft loads in 67 seconds, takes 5.8 GB, and the neighbours of a knowledge are found in milliseconds.
- Next — the table schema and spec 001.
