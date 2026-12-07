# Analysis 02 — language and database for the future

- **Date:** 8 December 2026
- **Status:** the assistant's analysis, requested by the author; the author has neither read nor approved it
- **Russian:** [`analysis-02-language-and-database.ru.md`](analysis-02-language-and-database.ru.md). The author reads and approves the Russian version; this one mirrors it.

The author's question (discussion 2, §32), translated:

> could you analyse whether there is a better language for our tasks (in the future), and whether a non-relational database may be needed. can you analyse what will be needed in the future. for now what we have is ok

**[D]** marks the author's decisions. Everything else is the assistant's hypothesis.

## The short answer

- **.NET and PostgreSQL stay, and not only "for now".** None of the future tasks visible today requires replacing them.
- **The project will have three languages, and that is fine.** C# for the application. TypeScript for the sky in the browser. Python for parsing dumps and for computations on the graphics card. Each sits where nothing replaces it without a loss.
- **A second database is not needed.** The first thing missing today is comparison by meaning. It comes as an extension to the same PostgreSQL. **Checked after this analysis, [probe 011](../probes/011-finding-knowledge-under-another-name.en.md):** the extension works, but its fast index with default settings lost a third of the answers, and version 1 turned out not to need vector comparison — word search finds no worse.
- **A graph database is not needed.** The measurement below: everything named in the concept takes PostgreSQL milliseconds. The condition under which this changes is named at the end.
- **Changing the language later is cheap; changing the database is expensive.** The data rules already live in the database (schema, reload, reconciliation), and the server on top of it is thin.

## Where the language matters

| Task | What matters in it | Language | Why |
|---|---|---|---|
| Application: question → route → knowledge → transition | Waits about 20 s for the AI and about 1 ms for the database | C# **[D]** | Language speed is invisible here. The author reads the code; strict types; good PostgreSQL support |
| The sky in the browser and on the phone | 3D graphics | TypeScript | The browser offers nothing else. A condition, not a choice |
| Parsing Wikipedia dumps | Once a month, 11.5 minutes | Python | Already written and working (probe 006) |
| Graphics-card computations: meaning of text | Ready-made models | Python | Models come out for it first |
| Whole-graph computations: star placement, areas, fundamentality | Once after a reload | Python | Ready-made libraries; C++ inside |
| Reload, reconciliation, neighbour lookup | Millions of rows at once | SQL | Already written (probe 010); independent of the application language |

Conclusion: the server language affects convenience, not speed. The product cannot be made faster by changing the language — it waits for the AI.

## What could replace .NET

- **TypeScript on the server** — the only serious rival. Pros: one language with the interface; a ready-made library for driving Claude Code exists (to the assistant's knowledge, for TypeScript and Python, not for .NET). Cons: the author does not read it the way they read C#; it changes the approved stack. In .NET generation runs by launching a command, as in probe 001, and that is enough.
- **Python on the server** — one language with the computations, but weaker types and a worse fit for a long-lived application.
- **Go, Rust** — give speed we do not need. Rust makes sense only as a separate program for heavy computation, if a measurement shows a bottleneck. There is none so far.

## What data we have and which database it needs

| Data | What is done with it | PostgreSQL |
|---|---|---|
| Knowledge registry, names, descriptions, questions, trail | Related records; nothing is lost; reload by merging | The native task of a relational database. Checked by probe 010 |
| Links and candidates, 45.4 M | Neighbours, two hops, a path between two knowledge rows | Milliseconds, see the measurement below |
| Raw AI responses | Keep as is, look inside occasionally | A `jsonb` field, already so |
| Meaning of text (vectors) | Find the nearest by meaning | The pgvector extension. Checked by probe 011: exact search over 1.85 M vectors takes 0.7–4.2 s; the fast index has to be tuned and compared with exact search |
| Text search, typos | Find a knowledge by an inexact name | Built-in search and `pg_trgm`. **Not checked** |
| Queue for preparing neighbours in advance | Take the next job | A plain table, no separate service |

A document store, an in-memory cache, a message broker — no task for any of them is in sight: there is one user and the data is interrelated.

## Measurement: how deep PostgreSQL walks the graph

The script is `prototype/tools/probe_schema/deep_walk.sql`, its output is `out/deep_walk.txt` beside it. The graph is all 45.4 M candidates of the draft.

| Query | Result | Time |
|---|---|---|
| Neighbours of "Энтропия" (Entropy) | 72 knowledge rows | 0.2 ms |
| Two hops from "Энтропия" | 2,243 | 21 ms |
| Two hops from "Россия" (Russia; probe 008) | 126,310 | 122 ms |
| Three hops from "Энтропия" | 64,627 | 0.6 s |
| Four hops from "Энтропия" | 587,116 | 2.8 s |
| Shortest path "Энтропия" → "Рифмованная проза" (Rhymed prose) | 4 hops | 22 ms |
| Shortest path "Рифмованная проза" → "Байкал" (Baikal) | 3 hops | 10 ms |
| Shortest path "Байкал" → "Энтропия" | 3 hops | 118 ms |

What follows:

- **Up to two hops, and a path between any two knowledge rows, are instant.** That covers everything named so far: neighbours, doors, a route, a transition animated along a chain of links.
- **The fourth hop reaches almost a third of all knowledge.** Beyond three hops a "neighbourhood" stops meaning anything: it is the whole graph. A graph database does not help here — any database has to go through that many rows.
- **Whole-graph tasks are a computation, not a query.** Star placement, areas and fundamentality are computed once after a reload and stored in a column. That calls for a library, not for another database.

What the measurement did not show:

- No graph database was run for comparison. "Does not help" is reasoning, not a measurement.
- The path search had no conditions: any candidate counts. A path over links of a given kind, or a weighted one, was not tested.
- The function returns the length of the path, not the path itself.
- One starting point, one query at a time, a warm database.

## What will be needed in the future

| What | When | How | What is new |
|---|---|---|---|
| Comparison by meaning — part of knowledge identity **[D]** | Stages 3–5 | Python on the graphics card computes vectors, pgvector stores and searches them | An extension in the same database. 1.85 M vectors take 3 to 8 GB and should fit in memory. Measured in probe 011: 2.9–4.8 GB, and the index takes as much again |
| Star placement, areas, fundamentality | Stage 6 | A batch computation in Python, results into columns | A graph library |
| Transition animated along a chain of links | Stage 6 | A function in the database | Nothing |
| Preparing neighbours in advance | Stage 4 | A queue in a table, a background job in the application | Nothing |
| Wikidata in full, 43.8 GB | When the author permits | A parser. Language speed shows here: if Python turns out slow, rewrite it in C# | Not measured |
| Recommendations by interests | After version 1 | Vectors and the author's trail | Same as for meaning |
| Other users | After version 1 | .NET and PostgreSQL cope | Hosting changes, not the language or the database |

## When to revisit

- **A graph database** — if a screen appears that needs, on every click, a query deeper than three hops with conditions on the link kind, and PostgreSQL after tuning answers in more than 0.3 s. Or if we find ourselves writing a third graph algorithm in SQL.
- **A separate vector database** — if there are tens of millions of vectors or the index stops fitting in memory. Not at 1.85 M.
- **The server language** — if a Claude Code capability is needed that is unavailable when launching a command. Or if the author stops reading the server code: then one language with the interface matters more.
- **Rust or C++** — if a measurement shows a bottleneck in our own computation.

## What was checked outside

- **Graph queries in PostgreSQL itself (SQL/PGQ)** were expected in version 19 but were removed in September 2026 before the release; not earlier than version 20, autumn 2027. They cannot be counted on. Sources: [Neon's overview](https://neon.com/postgresql/postgresql-19/sql-pgq-graph-queries), [the revert message on the PostgreSQL mailing list](https://www.postgresql.org/message-id/E1x3f62-00000003sxF-0zQO@gemulon.postgresql.org).
- **pgvector**, according to overviews, works well while the index fits in memory — that is single millions of vectors; the fast index accepts vectors of up to 2,000 dimensions. Sources: [ClickHouse](https://clickhouse.com/resources/engineering/scale-vector-search-postgres), [AWS](https://aws.amazon.com/blogs/database/running-pgvector-in-production-on-amazon-aurora-postgresql/). Both are vendors with an interest of their own. On our data (probe 011) the index with default settings returned 65–71% of the exact answer.
- The Apache AGE extension (a graph query language inside PostgreSQL) was not checked by the assistant: whether it works with version 18 is unknown.

## A question to the author

This analysis needs no decision: the proposal is to change nothing. One question for the future:

- **Check comparison by meaning with a probe?** It requires downloading a PostgreSQL image with pgvector and a model — several gigabytes; the assistant will name the exact size before downloading. The probe will show whether the database finds duplicates such as "Вращение Луны" (Rotation of the Moon) and the existing knowledge under a different name. **Done: probe 011.**
