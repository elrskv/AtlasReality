# ADR 0002 — Requests go through a mediator; commands and queries are separated

- **Status:** accepted
- **Date:** 8 December 2026
- **Basis:** the author's words (discussion 2, §63)
- **Russian version:** [`0002-mediator-and-cqrs.ru.md`](0002-mediator-and-cqrs.ru.md)

## Context

The service does two different kinds of work. Reading the sky and knowledge is frequent and fast (0.01–0.7 s according to probe 017). Writing a question or a card is rare, comes after a 7–8 second call to the AI and must land in a single transaction. Probe 017 showed one more cross-cutting need: a dry run, in which the transaction is rolled back.

## Decision

Said by the author (§63):

- **MediatR:** the endpoint does not know the handler; it sends a request to the mediator.
- **CQRS: a command and a query** are different types.
- **There are no replicas yet, but room for them is built in from the start.**

## The assistant's proposals

Hypotheses until the author approves them.

- **Our own marker interfaces** `ICommand<T>` and `IQuery<T>` on top of the library's interface. The pipeline decides what to do by the marker: a command gets the dry run (a rollback of its transaction), a query gets nothing extra. A dry run (`?dry=true`, `Atlas:ForceDry`) does not go to the working database (article 25): a rollback does not give back `IDENTITY` numbers, and a flight moves the session trail even in a dry run; where it is allowed and how tests recognise a copy — code standard, §10 and §12. The write transaction itself is opened by EF Core or by the handler (code standard, §7). As a side effect, the handlers and messages of slices do not depend on the library directly; what replacing it touches — [ADR 0005](0005-mediator-library-license.en.md).
- **A query handler does not write to the database.** A command handler returns exactly what the page needs after the write, not an entity.
- **Room for a replica is two entry points into the database:** a writing one (`AtlasDbContext`, with tracking) and a reading one (without tracking, with its own connection string). Today both strings lead to the same database. Queries use only the reading entry point. Commands write through the writing one; the shared readers that commands use too (`NameReconciler`, `KnowledgeReader`) go through the reading one today — safe while it leads to the main database.
- **What "room for a replica" does not include:** separate read models, events, queues, eventual consistency. None of this is built in.
- **The dry run** (`?dry=true` and the `ForceDry` setting from probe 017) becomes a step of the command pipeline.

## What was turned down

- **Handlers called directly from the endpoint.** Simpler by one layer, but the cross-cutting steps would have to be repeated in every endpoint.
- **Full CQRS with a separate read store.** One user and one database: synchronising two stores is work with no benefit.
- **Event sourcing.** The author's layer erases nothing as it is; an event log will not improve it.

## Consequences

- Moving reads to a replica is more than a connection-string edit. First every read a command's write depends on moves to the writing entry point: name reconciliation (otherwise a lagging replica misses a name just written, and the command makes a duplicate knowledge), the knowledge and its merge for a flight (otherwise the visit is written to a merged knowledge), checks under locks. The replica counts as connected once this scenario is checked: the next command arrives before the replica has seen the previous write. The cost that will arrive together with a replica: lag. That is why a command already returns to the page everything the page will show right after the write, and the page does not re-read what was just written.
- Every scenario gets two or three types (request, response, handler). For a simple read this is ceremony; it is accepted for the sake of uniformity.
- The assistant's honest assessment: a single user on a home PC will most likely never need a replica. Room for it costs one registration in `Program.cs`, so it is built in; nothing more is done for its sake.

## When to revisit

- The pipeline has accumulated steps that only one or two slices need — the step moves into the slice itself.
- Reads have started to get in the way of writes or vice versa — then a real replica and a conversation about lag.

## Addendum: a dry run happens only on a copy of the database (B001 1.4, 16 December 2026)

- A dry run rolls its transaction back, but `IDENTITY` numbers are not returned, so it never goes to the working database (article 25, TD-42). A copy is a database carrying the comment that `New-Copy.ps1` sets.
- `dry=true` on a database without the mark is a 403 `dry-run-forbidden` at the endpoint, before the pipeline (B001 1.4, clarification 29); `Atlas:ForceDry` on such a database keeps the service from starting (clarification 28). How it is built: the service standard, §5 and §10.
