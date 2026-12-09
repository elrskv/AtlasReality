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

- **Our own marker interfaces** `ICommand<T>` and `IQuery<T>` on top of the library's interface. The pipeline decides what to do by the marker: a command gets the dry run (a rollback of its transaction), a query gets nothing extra. The write transaction itself is opened by EF Core or by the handler (code standard, §7). As a side effect, the mediator library can be swapped without touching the slices (see [ADR 0005](0005-mediator-library-license.en.md)).
- **A query handler does not write to the database.** A command handler returns exactly what the page needs after the write, not an entity.
- **Room for a replica is two entry points into the database:** a writing one (`AtlasDbContext`, with tracking) and a reading one (without tracking, with its own connection string). Today both strings lead to the same database. Queries use only the reading entry point, commands only the writing one.
- **What "room for a replica" does not include:** separate read models, events, queues, eventual consistency. None of this is built in.
- **The dry run** (`?dry=true` and the `ForceDry` setting from probe 017) becomes a step of the command pipeline.

## What was turned down

- **Handlers called directly from the endpoint.** Simpler by one layer, but the cross-cutting steps would have to be repeated in every endpoint.
- **Full CQRS with a separate read store.** One user and one database: synchronising two stores is work with no benefit.
- **Event sourcing.** The author's layer erases nothing as it is; an event log will not improve it.

## Consequences

- Moving reads to a replica is an edit of the connection string and of the registration of the shared reader `KnowledgeReader` (code standard, §2); a read that a command's write depends on already goes through the writing context. The cost that will arrive together with a replica: lag. That is why a command already returns to the page everything the page will show right after the write, and the page does not re-read what was just written.
- Every scenario gets two or three types (request, response, handler). For a simple read this is ceremony; it is accepted for the sake of uniformity.
- The assistant's honest assessment: a single user on a home PC will most likely never need a replica. Room for it costs one registration in `Program.cs`, so it is built in; nothing more is done for its sake.

## When to revisit

- The pipeline has accumulated steps that only one or two slices need — the step moves into the slice itself.
- Reads have started to get in the way of writes or vice versa — then a real replica and a conversation about lag.
