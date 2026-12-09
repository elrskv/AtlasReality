# ADR 0008 — the service is split into four assemblies; a scenario is a folder, a type is a file; own services behind interfaces; errors are exceptions

- **Status:** the direction is the author's decision (§97); the structure is the assistant's proposal, in force under §98. Written by Opus instead of Fable (Fable's limit ran out); check under §99 — Opus review on 9 December, 12 findings worked through. Fable's review on 9 December, after the limit reset — 11 findings (TD-12): documents corrected at once, code — after TD-06. **GPT has not checked** — it will check after the daily limit resets.
- **Date:** 9 December 2026
- **Basis:** discussion 2, §96–97; technical debt register [`../tech-debt.ru.md`](../tech-debt.ru.md), items TD-01–TD-08
- **Russian version:** [`0008-backend-assemblies-and-style.ru.md`](0008-backend-assemblies-and-style.ru.md)
- **Replaces:** the assistant's proposals in [ADR 0001](0001-backend-application-shape.en.md) "one runnable project" and "Clean Architecture with four projects — rejected"; in [ADR 0003](0003-data-access-ef-core.en.md) — "the handler takes `DbContext` directly" (now through the interfaces `IAtlasDb` and `IAtlasReadDb`)

## Context

After reviewing the code of service B001 (3.5 thousand lines, one project `Atlas.Service`), the author wrote: everything in one assembly is bad for extension, there are few comments, DI use is not visible, is there Swagger (§96). Then the author decided on a structural and stylistic refactoring (§97). The service behaviour and the API contract do not change, so no new spec is written.

## Decision

**[D, §97]**
- Four assemblies: `Atlas.Domain` (entities, rules), `Atlas.Application` (scenarios by feature, MediatR), `Atlas.Infrastructure` (EF Core, migrations, AI), `Atlas.Api` (endpoints, host). Tests separately.
- A scenario is a folder, with one type per file: `Features/Questions/AskQuestion/` — `Command.cs`, `Handler.cs`, `Endpoint.cs`, `Request.cs`. A new class is added only when it cannot be avoided, and it lives in the folder for its responsibility.
- Own services have interfaces, and everything arrives through the constructor. There is no `new` of services in the code. `static` only for pure utilities with no dependencies.
- Errors are exceptions and one shared handler that turns them into ProblemDetails. This replaces `Result<T>` and `Failure`.

**[D, §96]** More comments.

**Remain:** feature slices (§63) — inside `Atlas.Application`; MediatR `[12.5.0]` ([ADR 0005](0005-mediator-library-license.en.md)); EF Core ([ADR 0003](0003-data-access-ef-core.en.md)); two entry points into the database ([ADR 0002](0002-mediator-and-cqrs.en.md)).

## Assistant's proposals

**Assemblies and references** (done this way in TD-01, commit 00aec7e). The file move did not land in it, but in the journal commits 3867bdd and 762ffdc of another session — it committed the shared index in full; from 3867bdd to 00aec7e the tree does not build. The history is public and is not rewritten (found by Fable's review).

| Assembly | References | What is inside |
|---|---|---|
| `Atlas.Domain` | nothing of its own, no packages | entities of the author's layer, codes (`Codes/`), pure reconciliation rules (`ReconciliationRule`, `NameScore`, `FirstLook`, `Resolution`) |
| `Atlas.Application` | Domain; `MediatR [12.5.0]`, `Microsoft.EntityFrameworkCore` (without a provider); `FrameworkReference Microsoft.AspNetCore.App` | `Features/<Feature>/<Scenario>/`; what is shared by a feature — in its folder; `Common/` — command and query markers, pipeline steps, errors, `IEndpoint`, text cleaning, the request text to the AI and parsing of its answer; interfaces of what Infrastructure implements |
| `Atlas.Infrastructure` | Application, Domain; EF Core Relational, Npgsql | `Persistence/` — two `DbContext`s, draft entities, configurations, migrations, the `migrate` command, dry run, write transactions; `Readers/` — reading in hand-written PostgreSQL SQL; `Ai/` — `claude -p` and `replay`; `Settings/` |
| `Atlas.Api` | Application, Infrastructure | `Program.cs`, service registration, exception handler, `wwwroot`, `openapi/v1.json`, `Atlas.Api.http`, `appsettings*.json` |
| `Atlas.Tests` | all four | scenarios through `WebApplicationFactory<Program>`, unit tests |

- **The runnable project is `Atlas.Api`.** The name `Atlas.Service` stays with probe 017 (`prototype/service/Atlas.Service`). Settings sections (`Atlas:Db`, `Atlas:Ai`, `Atlas__…`) do not change.
- **Visibility and registration.** The contract between assemblies (an interface that one declares and another implements; exceptions; `IDryRunScope`) is `public`. Implementations are `internal`. Each assembly registers itself: `AddAtlasApplication()` scans the Application assembly (MediatR handlers, `IEndpoint` endpoints, input validation), `AddAtlasInfrastructure()` — contexts, readers, AI. `Atlas.Api` only calls them.
- **The endpoint lives next to its handler** — in `Atlas.Application`, as in the author's example. **The assistant's reading, awaiting the author's word:** in §97 the author named `Atlas.Api` "addresses, the host", and in the example put `Endpoint.cs` in the scenario folder next to the handler; the two do not match, and the assistant chose the example (found by Fable's review; Fable also favours the example — a whole scenario in one folder costs more than Application without ASP.NET Core). If the author chooses endpoints in `Atlas.Api`, `Endpoint.cs` moves there; the rest does not change. Application references ASP.NET Core as part of the platform. Otherwise a scenario would be split across two assemblies. Minimal API input validation is a code generator; it describes the endpoints of the assembly where `AddValidation()` is called. Therefore `AddValidation()` and the interceptor namespaces are included in `Atlas.Application` (found by review: after the move a question that was too long went through with status 200; fixed in 14f5ca3, covered by tests).
- **The database is reached from Application.** Handlers see the interfaces `IAtlasDb` (the writing entry point: the `DbSet`s of the author's layer, `SaveChangesAsync`) and `IAtlasReadDb` (the reading one: the same `DbSet`s and the draft). They are implemented by `AtlasDbContext` and `AtlasReadDbContext` from Infrastructure. A LINQ query over a `DbSet` stays in the handler. There are no repositories per entity: EF Core is already a repository. **The draft is not visible in Application:** its entities (`DraftName`, `DraftArea`, `NameLookup`…) lie in `Infrastructure/Persistence` and are read only in `Infrastructure/Readers`. The layer that is reloaded does not get into Domain.
- **SQL for PostgreSQL — only in Infrastructure.** Name reconciliation, reading of knowledge and sky, `draft.first_ways`, `pg_advisory_xact_lock` locks — all go to `Infrastructure/Readers` behind the interfaces `INameReconciler`, `IKnowledgeReader`, `ISkyReader`.
- **Write transaction** — `IWriteTransactions.BeginAsync()` from Application, implemented in Infrastructure. It returns `IWriteTransaction` (`IAsyncDisposable`) with `LockAsync(kind, number)` (`pg_advisory_xact_lock`) and `CommitAsync()`. Rules: in a dry run `CommitAsync` does nothing, the rollback is done by the pipeline step; a transaction closed without `CommitAsync` (including because of an exception) is rolled back; any write that bypasses `SaveChangesAsync` goes only inside it.
- **Interfaces get** (TD-03): `IAiGateway`, `IQuestionAnswering` (now `new QuestionAnswering(...)` and `static` helpers), `IQuestionReader` (reading a question — LINQ over `IAtlasReadDb`, there is no SQL in it, so the implementation lies in `Application/Features/Questions`, code standard, §2), `ITrailStore` (session through `IHttpContextAccessor`; the implementation stays in `Application/Features/Travel` — it is not SQL and not an external system). Pure utilities stay `static`: `HumanText.Clean`, `RoutePrompt`, `RouteAnswerParser`, `ReconciliationRule`. Time — `TimeProvider`.
- **Exceptions** (TD-04) — in `Application/Common/Errors`: the base `AtlasException` and one per code. One table "exception → `status`, `title`, `type`" moves from the current `Problems.ToProblem`; the same `status`, `title`, `type`, `detail` go outward:

  | Exception | status | type |
  |---|---|---|
  | `InvalidInputException` | 400 | `invalid-input` |
  | `NotFoundException` | 404 | `not-found` |
  | `NothingBehindException` | 409 | `nothing-behind` |
  | `AiBadAnswerException` | 502 | `ai-bad-answer` |
  | `AiUnavailableException` | 502 | `ai-unavailable` |
  | `AiTimeoutException` | 504 | `ai-timeout` |

  Thrown by whoever knows the cause: a handler or the AI gateway. In `Atlas.Api` one `IExceptionHandler` writes ProblemDetails from the table. The rule "500 `unexpected` without details" applies only to exceptions that are not `AtlasException`; at present `CustomizeProblemDetails` rewrites any response with an exception into `unexpected` — this is fixed together with TD-04. The 400 and 404 responses that the framework itself builds are still matched. A contract test compares the whole ProblemDetails body for each code.
- **Names in the log and in OpenAPI.** Scenario types are named the same way in each folder (`Command`, `Handler`, `Request`). Therefore the OpenAPI schema name is built as the scenario folder name plus the type name (`AskQuestion` + `Request` = `AskQuestionRequest`, as now), and the log and diagnostics write the scenario name from the namespace, not `typeof(T).Name`.
- **What does not break.** A dry run rolls back the write in the `finally` of the pipeline step, so an exception does not prevent the rollback. Endpoints that call the AI pass `ApplicationStopping`, not the request token (§60). One thing changed (TD-04): expected errors go through ExceptionHandlerMiddleware, and it clears the response headers already set and adds Cache-Control: no-cache,no-store, Pragma: no-cache, Expires: -1. The body, status and content type stay as they were; the headers of an error response are not part of the contract.
- **OpenAPI is unchanged.** Paths, `operationId`, response codes, schemas and their names do not change in any commit. The document title and tags come from the assembly name: in TD-01 they became `Atlas.Api` instead of `Atlas.Service` (this is not the contract). Descriptions (`description`, `summary`) and examples (`example`) change only in the comment commits (TD-05) and the Swagger documentation commits (TD-06, after B001 version 1.1 is approved); their diff is reviewed by eye.
- **Order of commits** — each one builds without warnings and passes all tests (except the commits from 3867bdd to 00aec7e, see "Assemblies and references"):
  1. TD-01 (done): four assemblies; interfaces for the database entry points, transactions and readers; SQL — in `Infrastructure/Readers`. Logic untouched; `Result<T>`, nested types and `new QuestionAnswering` temporarily remain.
  2. TD-02: a folder per scenario, one type per file.
  3. TD-03: `IQuestionAnswering`, `IQuestionReader`, `ITrailStore`; removal of `new` and `static` helpers.
  4. TD-04: exceptions instead of `Result<T>`.
  5. TD-05 and TD-07: comments, explanation of the MediatR markers.

  After each: `dotnet build` without warnings; all tests on a freshly re-created `atlas_test`; OpenAPI — as stated above; `migrate --compare` — no differences. Review of each commit — under article 18 and §99.
- **Swagger UI (TD-06)** — after TD-05 and after B001 version 1.1 is approved. The author decided: API documentation is kept through Swagger (§102); clarification 1 of version 1.0 ("the interface is not installed") is cancelled by a new version of the spec.
- **Migrations** — in `Infrastructure/Persistence/Migrations`; numbers do not change, the history in the database recognises them; in the model snapshot only the type names changed. `src/tools/add-migration.cs` is an application file, not `dotnet ef`: it references `Atlas.Infrastructure` and writes the migration into its folder. The `migrate` command is run from the folder `src/Atlas.Api`.

## Addendum 1 — input checks on FluentValidation (§101)

**[D, §101]** Input checks of the service are on FluentValidation. Done in TD-09, commit 0b4d9cc; review by Opus under §99; GPT and Fable did not check.

Assistant's proposals:
- **Packages** `FluentValidation` and `FluentValidation.DependencyInjectionExtensions` version 12.2.0, licence Apache-2.0 (read in the `.nuspec` of both packages on nuget.org). The version is pinned exactly, `[12.2.0]`, as MediatR (ADR 0005): moving to a newer one — after the licence is checked. Only `Atlas.Application` references them.
- **The validator lies next to the command or query:** `Features/<Feature>/<Scenario>/Validator.cs`, `internal sealed class Validator : AbstractValidator<Command>`. `AddValidatorsFromAssembly` in `AddAtlasApplication()` finds the validators, including the internal types.
- **The pipeline step** `ValidationBehavior` runs all validators of the request before the handler and throws `InvalidInputException` with the text of the first error — outward 400 `invalid-input`, the body the same as the handler gave before. Order of steps: logging, validation, dry run. A rejection goes into the log together with the time; nothing is written before validation, so there is nothing to roll back.
- **Two layers, each with its own role.** Minimal API attributes (`[Required]`, `[StringLength]`, `[Range]`) stay at the boundary: they check the shape of the request and give the OpenAPI schema constraints (`maxLength`, `minimum`); without them the contract would change. Validators hold the rules of the command: the question is not empty after text cleaning, the number of the next question is from 1 to 3. Rules that need the database (the knowledge does not exist, nothing comes before it) stay in the handlers.
- **A validator does not go to the database or to external systems:** the check is a pure function of the command.

## Rejected

- Endpoints in `Atlas.Api`, handlers in `Atlas.Application`: one scenario in two assemblies, and the author keeps the endpoint next to its handler.
- Application without EF Core, only its own repositories: a repository per entity for one developer is ceremony. LINQ over a `DbSet` behind a context interface gives the same boundary.
- Draft entities in Domain: the reloaded layer and the service representation `name_lookup` are not the author's domain.
- A separate `Atlas.Contracts` assembly for response types: responses belong to slices (code standard, §3), and there is no second .NET client.
- Keeping the old name `Atlas.Service` in OpenAPI: it already belongs to the probe, and the title and tags are not the contract.

## Consequences

- A new rule is visible in the assemblies: Domain cannot reference EF Core, Application — Npgsql and Infrastructure.
- More files: a scenario of one file becomes a folder of three to five. This is the price the author chose.
- `Atlas.Application` knows ASP.NET Core — a departure from the "clean" scheme for the sake of a whole slice — and includes the input-validation generator itself.
- Together with TD-01 the following are corrected: `.claude/launch.json` (the `product*` configurations point to `src/Atlas.Api`, the recorded answers — `src/Atlas.Tests/replay`), `src/sky/package.json` (the path to the OpenAPI description — the sky session), `CLAUDE.md` and the `db-design` skill (running `migrate`), the service code standard (version 0.3).

## When to revisit

- A second .NET client or a second host appears — then a separate contracts assembly, or endpoints in the host.
- Application is needed without the web (background processing, console) — then the endpoints move to `Atlas.Api`.
- Fable or GPT finds a flaw in the structure during a check — this ADR is revised.
