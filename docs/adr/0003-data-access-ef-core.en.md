# ADR 0003 — Data access: EF Core for the author's layer, SQL where it is needed

- **Status:** accepted
- **Date:** 8 December 2026
- **Basis:** the author's words (discussion 2, §63); the two layers of the database were approved earlier (§28)
- **Russian version:** [`0003-data-access-ef-core.ru.md`](0003-data-access-ef-core.ru.md)

## Context

The database has two layers (§28). The author's layer (`atlas`, thirteen tables) only grows, and it must not be lost (§35). The draft (`draft`) is reloaded in full by SQL scripts: 2.1 million articles, 5 million names, 45 million link candidates. Some of the rules live in the database as functions (`atlas.norm`, `draft.first_ways`). The probe 017 service talked to the database with bare Npgsql and assembled JSON in the queries.

## Decision

Said by the author (§63): **EF Core.**

## The assistant's proposals

Hypotheses until the author approves them. The schema rules are in [`../db-design/standards.en.md`](../db-design/standards.en.md).

- **EF Core 11 and the Npgsql 11 provider** are the main access path to the author's layer: entities, change tracking, the command's transaction.
- **EF Core migrations own only the `atlas` schema.** The draft is owned by the reload scripts; in EF Core its tables are mapped as read-only and excluded from migrations.
- **The first migration adopts the existing schema** rather than creating it: `atlas` already holds the author's data. Exactly how is a question for spec B001.
- **A migration is not applied at service startup.** It is applied by a separate command, after a backup of the author's layer, first on a copy restored from the backup.
- **Names in the database are `snake_case`** through the `EFCore.NamingConventions` package (version 11.0.0 has been released).
- **Reading:** a LINQ query projected straight into the response, without tracking. Where LINQ does not fit — parameterised SQL: graph traversal, recursive queries, calls to database functions, heavy joins with the draft. The SQL lives in the slice that uses it.
- **No generic repository.** `DbContext` is already both a repository and a unit of work; the handler uses it directly. *(Superseded by [ADR 0008](0008-backend-assemblies-and-style.en.md): the handler takes `DbContext` through the interfaces `IAtlasDb` and `IAtlasReadDb`; there is still no generic repository.)*
- **Asynchronous calls only.**

## What was turned down

- **Bare Npgsql or Dapper everywhere.** For writes to the author's layer one would have to maintain by hand what EF Core gives for free: relationships, insert order, migrations.
- **EF Core for everything, including the draft.** Reloading 45 million rows is a job for `COPY` and SQL, not for an ORM.
- **Migrations by a separate tool (DbUp, Flyway).** A second tool for something EF Core does itself; revisit if EF Core migrations start getting in the way.

## Consequences

- The product's `DbContext` knows nothing about the probe schemas (`probe_*`): the product does not depend on them.
- Database functions and views are created by a migration as SQL — EF Core does not derive them itself.
- The probe 010 schema names indexes and constraints differently from the EF Core defaults. Which names stay is decided by spec B001.

## When to revisit

- A LINQ query is consistently several times slower than the same SQL — that query is rewritten in SQL, the decision does not change.
- EF Core migrations cannot cope with a change without downtime or with large tables — then a separate migration tool.
