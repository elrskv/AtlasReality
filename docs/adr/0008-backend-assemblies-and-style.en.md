# ADR 0008 — the service is split into four assemblies; a scenario is a folder, a type is a file; own services behind interfaces; errors are exceptions

- **Status:** accepted. The direction is the author's decision (§96, §97). The structure was written by Opus instead of Fable: Fable's limit ran out. **Awaits review by Fable** and a blind GPT check (article 18): the daily check limit is used up, the check is postponed.
- **Date:** 9 December 2026
- **Basis:** discussion 2, §96–97; technical debt register [`../tech-debt.ru.md`](../tech-debt.ru.md), items TD-01–TD-08
- **Russian version:** [`0008-backend-assemblies-and-style.ru.md`](0008-backend-assemblies-and-style.ru.md)
- **Replaces:** the assistant's proposals in [ADR 0001](0001-backend-application-shape.en.md) "one runnable project" and "Clean Architecture with four projects — rejected"

## Context

After reviewing the code of service B001 (3.5 thousand lines, one project `Atlas.Service`), the author wrote: everything in one assembly is bad for extension, there are few comments, DI use is not visible, there is no Swagger (§96). Then the author decided on a structural and stylistic refactoring (§97). The service behaviour and the API contract do not change, so no new spec is written.

## Decision

**[D, §97]**
- Four assemblies: `Atlas.Domain` (entities, rules), `Atlas.Application` (scenarios by feature, MediatR), `Atlas.Infrastructure` (EF Core, migrations, AI), `Atlas.Api` (endpoints, host). Tests separately.
- A scenario is a folder, with one type per file: `Features/Questions/AskQuestion/` — `Command.cs`, `Handler.cs`, `Endpoint.cs`, `Request.cs`. A new class is added only when it cannot be avoided, and it lives in the folder of its responsibility.
- Own services have interfaces, and everything comes in through the constructor. There is no `new` of services in the code. `static` only for pure utilities without dependencies.
- Errors are exceptions and one shared handler that turns them into ProblemDetails. This replaces `Result<T>` and `Failure`.

**[D, §96]** More comments. There is a Swagger page. The use of MediatR is visible from the code.

**Remain:** feature slices (§63) — inside `Atlas.Application`; MediatR `[12.5.0]` ([ADR 0005](0005-mediator-library-license.en.md)); EF Core ([ADR 0003](0003-data-access-ef-core.en.md)); two entry points to the database ([ADR 0002](0002-mediator-and-cqrs.en.md)).

## Assistant's proposals

**Assemblies and references.** Folders `src/Atlas.Domain`, `src/Atlas.Application`, `src/Atlas.Infrastructure`, `src/Atlas.Api`, `src/Atlas.Tests`.

| Assembly | References | What is inside |
|---|---|---|
| `Atlas.Domain` | nothing of its own, no packages | entities, codes (`Codes/`), pure rules: `Reconciling/ReconciliationRule`, `NameScore` and similar |
| `Atlas.Application` | Domain; packages `MediatR [12.5.0]`, `Microsoft.EntityFrameworkCore` (without a provider); `FrameworkReference Microsoft.AspNetCore.App` | `Features/<Feature>/<Scenario>/`; what is shared by a feature — in its folder (`Features/Questions/QuestionView.cs`); `Common/` — command and query markers, pipeline steps, exceptions, `IEndpoint`, text cleaning; interfaces of what Infrastructure implements |
| `Atlas.Infrastructure` | Application, Domain; EF Core with Npgsql | `Persistence/` — two `DbContext`s, configurations, migrations, the `migrate` command, dry run; `Readers/` — reading with hand-written PostgreSQL SQL; `Ai/` — `claude -p` and `replay` |
| `Atlas.Api` | Application, Infrastructure | `Program.cs`, service registration, exception handler, Swagger, `wwwroot`, `openapi/v1.json`, `Atlas.Api.http`, `appsettings*.json` |
| `Atlas.Tests` | all four | scenarios through `WebApplicationFactory<Program>`, unit tests |

- **The runnable project is called `Atlas.Api`.** The name `Atlas.Service` stays with probe 017 (`prototype/service/Atlas.Service`), so there is no longer confusion between two projects with one name. Settings sections (`Atlas:Db`, `Atlas:Ai`, `Atlas__…`) do not change. In `.claude/launch.json` only the launch folder changes.
- **The endpoint lives next to its handler** — in `Atlas.Application`, as in the author's example. Because of this, Application references ASP.NET Core as part of the platform. Otherwise a scenario would be split across two assemblies, and that is what the slice protects against. `Atlas.Api` does not write endpoints: only the host and cross-cutting things.
- **The database is reached from Application.** Handlers see the interfaces `IAtlasDb` (the writing entry point: the `DbSet`s of the author's layer, `SaveChangesAsync`) and `IAtlasReadDb` (the reading one: the same `DbSet`s and the draft). They are implemented by `AtlasDbContext` and `AtlasReadDbContext` from Infrastructure. A LINQ query over a `DbSet` stays in the handler. There are no repositories per entity: EF Core is already a repository.
- **SQL for PostgreSQL — only in Infrastructure.** Everything that writes SQL by hand (name reconciliation, reading of knowledge and sky, `draft.first_ways`, `pg_advisory_xact_lock` locks) goes to `Infrastructure/Readers` behind interfaces from Application: `INameMatcher`, `IKnowledgeReader`, `IQuestionReader`, `ISkyReader`. The write lock and transaction — `IWriteTransactions.BeginAsync()`, which returns a transaction with `LockAsync(kind, number)` and `CommitAsync()`. In a dry run there is no commit, as now (code standard, §7).
- **Interfaces get:** `IAiGateway`, `IQuestionAnswering` (AI answer, reconciliation, writing of the route — now `new QuestionAnswering(...)` and `static` helpers), `INameReconciler`, the readers above, `ITrailStore`, `IWriteTransactions`. Pure utilities stay `static`: `HumanText.Clean`, `RoutePrompt`, `RouteAnswerParser`, `ReconciliationRule`. Time — `TimeProvider`.
- **Exceptions** live in `Application/Common/Errors`. A base `AtlasException(ProblemCode, detail)` and one per code: `InvalidInputException` (400 `invalid-input`), `NotFoundException` (404 `not-found`), `NothingBehindException` (409 `nothing-behind`), `AiBadAnswerException` (502 `ai-bad-answer`), `AiUnavailableException` (502 `ai-unavailable`), `AiTimeoutException` (504 `ai-timeout`). The one who knows the cause throws them: a handler or the AI gateway. In `Atlas.Api` one `IExceptionHandler` turns them into ProblemDetails with the same `type` and `detail`; any other exception — 500 `unexpected` without details outward. Handlers return a response, not `Result<T>`. An expected outcome that is not an error (for example `firstVisit = false`) stays a value in the response.
- **What does not break.** A dry run rolls back the write in the `finally` of the pipeline step, so an exception does not prevent the rollback. Endpoints that call AI still pass `ApplicationStopping`, not the request token: the answer is written even if the client has left (§60). The OpenAPI description is built at build time from `Atlas.Api`, and the file `openapi/v1.json` must match the current one.
- **Order of commits** — each one builds without warnings and passes all tests:
  1. TD-01: four assemblies, files moved, logic untouched (`Result<T>` and nested types temporarily stay);
  2. TD-02: a folder per scenario, one type per file;
  3. TD-03: interfaces and DI, SQL goes to `Infrastructure/Readers`;
  4. TD-04: exceptions instead of `Result<T>`;
  5. TD-05 and TD-07: comments, explanation of the MediatR markers; TD-06: Swagger UI page over the same `/openapi/v1.json`.

  After each: `dotnet build` without warnings; all tests on a freshly re-created `atlas_test`; `openapi/v1.json` unchanged (`git diff` empty); `migrate --compare` — no differences. The contract test checks the `.http` responses. Blind GPT check of each commit — when the limit is back.
- **Migrations** move to `Infrastructure/Persistence/Migrations`. Migration numbers do not change; the history in the database recognises them. `src/tools/add-migration.cs` points to `--project Atlas.Infrastructure --startup-project Atlas.Api`. The `migrate` command is run the same way — from the folder `Atlas.Api`.

## Rejected

- Endpoints in `Atlas.Api`, handlers in `Atlas.Application`: one scenario in two assemblies, and the author keeps the endpoint next to its handler.
- Application without EF Core, only its own repositories: a repository per entity for one developer is ceremony. LINQ over a `DbSet` behind a context interface gives the same boundary.
- A separate `Atlas.Contracts` assembly for response types: responses belong to slices (code standard, §3), and there is no second .NET client.
- Renaming the probe 017 project to a new name: the probe is one-off and is not touched.

## Consequences

- A new rule is visible in the assemblies: Domain cannot reference EF Core, Application — Npgsql.
- More files: a scenario of one file becomes a folder of three to five. This is the price the author chose.
- `Atlas.Application` knows ASP.NET Core — a departure from the "clean" scheme for the sake of a whole slice. It is recorded here, not done silently.
- The service code standard changes to fit this layout (version 0.3): sections 2–6, the comments rule (TD-05) and style (TD-08).

## When to revisit

- A second .NET client or a second host appears — then a separate contracts assembly, or endpoints in the host.
- Application is needed without the web (background processing, console) — then endpoints move to `Atlas.Api`.
- Fable or GPT finds a flaw in the structure during a check — this ADR is revised.
