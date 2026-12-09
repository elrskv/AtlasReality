# ADR 0001 — One service on .NET 11, code by feature, Minimal API

- **Status:** accepted
- **Date:** 8 December 2026
- **Basis:** the author's words (discussion 2, §63); the stack .NET + PostgreSQL + web interface was approved earlier (29 November)
- **Russian version:** [`0001-backend-application-shape.ru.md`](0001-backend-application-shape.ru.md)
- **Partly superseded:** the assistant's proposals "one runnable project" and "Clean Architecture with four projects — rejected" are superseded by [ADR 0008](0008-backend-assemblies-and-style.en.md) by the author's decision (§97); the same goes for "a slice is one file per scenario" (now a folder per scenario, a type per file) and `DryRunInterceptor.BeginAsync` (now `IWriteTransactions.BeginAsync`). Feature slices and Minimal API stay.

## Context

The product is written by one developer; version 1 is a local application for the author, opened from a phone over the home network. The probe 017 service showed that the scenarios "question → route → knowledge → transition" fit .NET and PostgreSQL. The probe code is throwaway: four files with no boundaries between scenarios. The product needs a layout in which a new scenario is added without touching its neighbours.

## Decision

Said by the author (§63):

- **.NET 11.**
- **Feature Slice:** code is laid out by feature, not by technical layer.
- **Minimal API** with convenient endpoint registration.
- **SOLID as needed**; anti-patterns are ruled out.

## The assistant's proposals

Hypotheses until the author approves them. Details are in [`../code-design/backend.en.md`](../code-design/backend.en.md).

- **One runnable project** and a test project. Boundaries are kept by folders. A second project appears with a second runnable process (for example, a draft loader), not earlier.
- **A slice is one file per scenario** *(superseded by ADR 0008: a folder per scenario, a type per file)*: the request, the handler, the endpoint and input validation live together, in `Features/<Feature>/<Scenario>.cs`.
- **The slice declares its own endpoint** through the `IEndpoint` interface; `Program.cs` wires up all endpoints with one line. A new scenario requires no edits to shared files.
- **Shared between slices** is only what is actually shared: the entities of the author's layer, data access, calls to the AI. Shared code appears after the second repetition, not in advance.
- **Which SOLID rules count as "as needed" and which anti-patterns are named explicitly** — in the code standard.

## What was turned down

- **Layers (Controllers / Services / Repositories) or Clean Architecture with four projects.** One scenario gets smeared across four folders; for one developer this is a cost with no benefit.
- **MVC controllers.** Minimal API is shorter and fits "one endpoint — one slice" better.
- **Several services.** One user, one PC: distribution gives nothing and takes time.

## Consequences

- To add a scenario, add a file. To remove one, delete the file.
- Slices may repeat each other in small things. This is accepted: repetition is cheaper than a wrong shared abstraction.
- Cross-cutting concerns (logging, dry run) live in the mediator pipeline — [ADR 0002](0002-mediator-and-cqrs.en.md). The write transaction is opened by EF Core on `SaveChangesAsync` or by the handler through `DryRunInterceptor.BeginAsync` (by ADR 0008 — `IWriteTransactions.BeginAsync`); the pipeline owns only the dry-run rollback (code standard, §7): a transaction around the whole handler would be held while the AI answers. So whatever a command read before the AI answered and its write depends on is read again under a lock (`pg_advisory_xact_lock`) in the short write transaction: two simultaneous "next questions" to one suggestion make two questions, not a key conflict — the second takes the AI answer it already has and writes it as a separate question (B001, clarification 6).

## When to revisit

- A second runnable process with shared code has appeared — extract a shared project.
- A slice has grown past a few hundred lines — split the file inside the feature folder, do not change the layout.
