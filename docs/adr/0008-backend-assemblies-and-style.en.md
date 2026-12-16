# ADR 0008 — the service is split into four assemblies; a scenario is a folder, a type is a file; own services behind interfaces; errors are exceptions

- **Status:** the direction is the author's decision (§97); the structure is the assistant's proposal, in force under §98. Written by Opus instead of Fable (Fable's limit ran out); check under §99 — Opus review on 9 December, 12 findings worked through. Fable's review on 9 December, after the limit reset — 11 findings (TD-12): documents corrected at once, code — after TD-06. **GPT has not checked** — it will check after the daily limit resets. Where the endpoints live, the author decided in §104: addendum 2 (written by Fable on 9 December), the main text corrected to match it.
- **Date:** 9 December 2026
- **Basis:** discussion 2, §96–97, §101, §104; technical debt register [`../tech-debt.ru.md`](../tech-debt.ru.md), items TD-01–TD-08
- **Russian version:** [`0008-backend-assemblies-and-style.ru.md`](0008-backend-assemblies-and-style.ru.md)
- **Replaces:** the assistant's proposals in [ADR 0001](0001-backend-application-shape.en.md) "one runnable project" and "Clean Architecture with four projects — rejected"; in [ADR 0003](0003-data-access-ef-core.en.md) — "the handler takes `DbContext` directly" (now through the interfaces `IAtlasDb` and `IAtlasReadDb`)

## Context

After reviewing the code of service B001 (3.5 thousand lines, one project `Atlas.Service`), the author wrote: everything in one assembly is bad for extension, there are few comments, DI use is not visible, is there Swagger (§96). Then the author decided on a structural and stylistic refactoring (§97). The service behaviour and the API contract do not change, so no new spec is written.

## Decision

**[D, §97]**
- Four assemblies: `Atlas.Domain` (entities, rules), `Atlas.Application` (scenarios by feature, MediatR), `Atlas.Infrastructure` (EF Core, migrations, AI), `Atlas.Api` (endpoints, host). Tests separately.
- A scenario is a folder, with one type per file: `Features/Questions/AskQuestion/` — `Command.cs`, `Handler.cs`, `Endpoint.cs`, `Request.cs`. A new class is added only when it cannot be avoided, and it lives in the folder for its responsibility.
- **[D, §104]** refines the example: the API endpoints live in `Atlas.Api`, the folders repeat the `Atlas.Application` scenarios (`Api/Features/Questions/AskQuestion/Endpoint.cs`); `Atlas.Application` does not depend on ASP.NET Core. The structure — addendum 2.
- Own services have interfaces, and everything arrives through the constructor. There is no `new` of services in the code. `static` only for pure utilities with no dependencies.
- Errors are exceptions and one shared handler that turns them into ProblemDetails. This replaces `Result<T>` and `Failure`.

**[D, §96]** More comments.

**Remain:** feature slices (§63) — inside `Atlas.Application`; MediatR `[12.5.0]` ([ADR 0005](0005-mediator-library-license.en.md)); EF Core ([ADR 0003](0003-data-access-ef-core.en.md)); two entry points into the database ([ADR 0002](0002-mediator-and-cqrs.en.md)).

## Assistant's proposals

**Assemblies and references** (done this way in TD-01, commit 00aec7e). The file move did not land in it, but in the journal commits 3867bdd and 762ffdc of another session — it committed the shared index in full; from 3867bdd to 00aec7e the tree does not build. The history is public and is not rewritten (found by Fable's review).

| Assembly | References | What is inside |
|---|---|---|
| `Atlas.Domain` | nothing of its own, no packages | entities of the author's layer, codes (`Codes/`), pure reconciliation rules (`ReconciliationRule`, `NameScore`, `FirstLook`, `Resolution`) |
| `Atlas.Application` | Domain; `MediatR [12.5.0]`, `FluentValidation [12.2.0]`, `Microsoft.EntityFrameworkCore` (without a provider); no ASP.NET Core **[D, §104]** | `Features/<Feature>/<Scenario>/` — the command or query, the handler, the validator; what is shared by a feature — in its folder; `Common/` — command and query markers, pipeline, exceptions, the request text to the AI and parsing of its answer; interfaces of what Infrastructure and Api implement |
| `Atlas.Infrastructure` | Application, Domain; EF Core Relational, Npgsql; no ASP.NET Core (addendum 2) | `Persistence/` — two `DbContext`s, draft entities, configurations, migrations, the `migrate` command, dry run, write transactions; `Readers/` — reading on SQL PostgreSQL; `Ai/` — `claude -p` and `replay`; `Network/` — the listen plan, the adapters of the PC, the router of the home network (B002); `Settings/` — settings and their checks |
| `Atlas.Api` | Application, Infrastructure; ASP.NET Core | `Features/<Feature>/<Scenario>/` — `Endpoint.cs`, `Request.cs` **[D, §104]**; `Platform/` — service wiring, `Commands` (reading the command line: the service, `migrate`, `home-network remember`), `IEndpoint`, request shape validation, errors in ProblemDetails, Swagger, response texts (`Localization`, ADR 0009), network (`Network`) and sky files (`Sky`, B002); the session trail; `Program.cs`, `openapi/v1.json`, `Atlas.Api.http`, `appsettings*.json` |
| `Atlas.Tests` | all four | scenarios through `WebApplicationFactory<Program>`, unit tests |

- **The runnable project is `Atlas.Api`.** The name `Atlas.Service` stays with probe 017 (`prototype/service/Atlas.Service`). Settings sections (`Atlas:Db`, `Atlas:Ai`, `Atlas__…`) do not change.
- **Visibility and registration.** The contract between assemblies (an interface that one declares and another implements; exceptions; `IDryRunScope`) is `public`. Implementations are `internal`. Commands, queries and their responses are a contract too: `Atlas.Api` sends them (addendum 2). Each assembly registers itself: `AddAtlasApplication()` scans the Application assembly (MediatR handlers, validators), `AddAtlasInfrastructure()` — contexts, readers, AI; `AddAtlasPlatform()` in `Atlas.Api` calls them and adds its own: endpoints, request shape validation, errors, session.
- **Endpoints live in `Atlas.Api`, the folders repeat the scenarios [D, §104].** `Atlas.Api/Features/Questions/AskQuestion/Endpoint.cs` — the endpoint of the scenario `Atlas.Application/Features/Questions/AskQuestion/`. `Atlas.Application` does not reference ASP.NET Core. Until §104 the endpoints lay in Application, by the assistant's reading (the example in §97); the author chose otherwise. Minimal API input validation is a code generator; it describes the endpoints of the assembly where `AddValidation()` is called, so `AddValidation()` moves together with the endpoints (after the first move a question that was too long went through with status 200 — 14f5ca3; tests hold this). What exactly moves — addendum 2.
- **The database is reached from Application.** Handlers see `IAtlasDb` (the writing entry point: the `DbSet`s of the author's layer, `SaveChangesAsync`) and `IAtlasReadDb` (the reading one: knowledge, questions, route steps). They are implemented by `AtlasDbContext` and `AtlasReadDbContext`. A LINQ query over a `DbSet` stays in the handler; there are no repositories per entity. **The draft is not visible in Application:** its entities (`DraftName`, `DraftArea`, `NameLookup`…) lie in `Infrastructure/Persistence` and are read only in `Infrastructure/Readers`. The layer that is reloaded does not get into Domain.
- **SQL for PostgreSQL — only in Infrastructure.** Name reconciliation, reading of knowledge and sky, `draft.first_ways` go to `Infrastructure/Readers` behind the interfaces `INameReconciler`, `IKnowledgeReader`, `ISkyReader`.
- **Write transaction** — `IWriteTransactions.BeginAsync()` from Application, implemented in Infrastructure. It returns `IWriteTransaction` (`IAsyncDisposable`) with `LockAsync(kind, number)` (`pg_advisory_xact_lock`) and `CommitAsync()`. Rules: in a dry run `CommitAsync` does nothing, the rollback is done by the pipeline step; a transaction closed without `CommitAsync` (including because of an exception) is rolled back; any write that bypasses `SaveChangesAsync` goes only inside it.
- **Interfaces get** (TD-03): `IAiGateway`, `IQuestionAnswering` (now `new QuestionAnswering(...)` and `static` helpers), `ITrailStore` (the interface — in `Application/Features/Travel`; the session implementation through `IHttpContextAccessor` — in `Atlas.Api`, addendum 2). `IQuestionReader` from TD-03 is removed: it has one consumer, it is a shim (addendum 2). Pure utilities stay `static`: `SubmissionText.Canonical` (`HumanText.Clean` was removed in B001 1.4), `RoutePrompt`, `RouteAnswerParser`, `ReconciliationRule`. Time — `TimeProvider`.
- **Exceptions** (TD-04) — in `Application/Common/Errors`: the base `AtlasException`, the code `ProblemCode` and one exception per code. The table "code → `status`, `title`, `type`" and everything else about ProblemDetails is in `Atlas.Api/Platform/Errors` (addendum 2): Application does not know HTTP codes. The same `status`, `title`, `type`, `detail` go outward:

  | Exception | status | type |
  |---|---|---|
  | `InvalidInputException` | 400 | `invalid-input` |
  | `NotFoundException` | 404 | `not-found` |
  | `NothingBehindException` | 409 | `nothing-behind` |
  | `AiBadAnswerException` | 502 | `ai-bad-answer` |
  | `AiUnavailableException` | 502 | `ai-unavailable` |
  | `AiTimeoutException` | 504 | `ai-timeout` |

  Thrown by whoever knows the cause: a handler or the AI gateway. In `Atlas.Api` one `IExceptionHandler` writes ProblemDetails from the table. The rule "500 `unexpected` without details" applies only to exceptions that are not `AtlasException`; before TD-04 `CustomizeProblemDetails` rewrote any response with an exception into `unexpected` — fixed in TD-04. The 400 and 404 responses that the framework itself builds are still matched. A contract test compares the whole ProblemDetails body for each code.
- **Names in the log and in OpenAPI.** Scenario types are named the same way in each folder (`Command`, `Handler`, `Request`). Therefore the OpenAPI schema name is built as the scenario folder name plus the type name (`AskQuestion` + `Request` = `AskQuestionRequest`, as now), and the log and diagnostics write the scenario name from the namespace, not `typeof(T).Name`. The scenario folder is recognised in both assemblies: `Atlas.Application.Features.…` and `Atlas.Api.Features.…` (addendum 2).
- **What does not break.** A dry run rolls back the write in the `finally` of the pipeline step, so an exception does not prevent the rollback. Endpoints that call the AI pass `ApplicationStopping`, not the request token (§60). One thing changed (TD-04): expected errors go through ExceptionHandlerMiddleware, and it clears the response headers already set and adds Cache-Control: no-cache,no-store, Pragma: no-cache, Expires: -1. The body, status and content type stay as they were; the headers of an error response are not part of the contract. (Later, step 7 of addendum 2, the error body was reduced to four fields — per B001 clarification 4.)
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
- **Two layers, each with its own role.** Minimal API attributes (`[Required]`, `[StringLength]`, `[Range]`) stay at the boundary (for the question length, until version 1.2; see the amendment below): they check the shape of the request and give OpenAPI schema constraints where the generator sees them: on request parameters (`minimum`, `maximum`) — yes; on a body property, `[StringLength]` on a positional record parameter does the check, but `maxLength` does not reach the schema (found in the Opus review). Moving the attribute to the property would add `maxLength` to the contract, which is a new version of the spec; until version 1.2 the length was checked but not named in the description. Without them the contract would change. **Amendment (B001 1.2, §105): a length that comes from a setting is checked by the validator, not by an attribute.** The question length limit is the setting `Atlas:Questions:MaxLength`; `[StringLength]` with a number in code is gone, and a schema transformer writes `maxLength` into the schema from the same setting. Validators hold the rules of the command: the question length from the setting, the question is not empty after text cleaning, the number of the next question is from 1 to 3. Rules that need the database (the knowledge does not exist, nothing comes before it) stay in the handlers.
- **A validator does not go to the database or to external systems:** the check is a pure function of the command.

## Addendum 2 — endpoints in `Atlas.Api`, Application without ASP.NET Core (§104)

**[D, §104]** The endpoints of the API live in `Atlas.Api`; the folders repeat the `Atlas.Application` scenarios (`Api/Features/Questions/AskQuestion/Endpoint.cs`); `Atlas.Application` does not depend on ASP.NET Core.

The rest is the assistant's proposal (Fable, 9 December); in force under §98, the author may cancel it. The API contract does not change: `openapi/v1.json` — paths, `operationId`, codes, schemas and their names — is the same in every commit.

**1. What moves to `Atlas.Api`.** The rule: everything that knows HTTP lives in `Atlas.Api`.

| What | From (Application) | To (Api) | Why |
|---|---|---|---|
| `Endpoint.cs`, nine | `Features/<Feature>/<Scenario>/` | `Features/<Feature>/<Scenario>/` | the author's decision |
| `Request.cs`, two | the same | next to the endpoint | it is the body of the HTTP request; its attributes are read by the validation generator, which sees only its own assembly |
| `IEndpoint`, `EndpointRegistration`, `ProblemResponses` | `Common/Endpoints` | `Platform/Endpoints`, all `internal` | only the endpoints need them |
| `WriteModeExtensions` (`mode.Request(dry)`) | `Common/Pipeline` | `Platform/Endpoints` | so the endpoint asks for a dry run; `WriteMode` itself stays in Application |
| `AddValidation()`, interceptor namespaces | `ApplicationSetup`, `.csproj` | `Platform/Setup.cs`; the interceptors come from `Microsoft.NET.Sdk.Web` | the generator describes the endpoints of its own assembly |
| `Problems` (`CustomizeProblemDetails`), `ProblemTable`, `ProblemInfo` | `Common/Errors` | `Platform/Errors`, all `internal`; `AtlasExceptionHandler` goes there too | point 4 |
| Implementation of `ITrailStore` on the session, `AddHttpContextAccessor()` | `Features/Travel/TrailStore.cs` | `Features/Travel/SessionTrailStore.cs` | the session is ASP.NET Core; what is shared by a feature lies in the feature's folder |

Stays in Application: `Command.cs`, `Query.cs`, `Handler.cs`, `Validator.cs`; responses (`QuestionView`, `Arrival`…); `ITrailStore` and what is pure about the trail — the length limit `ITrailStore.MaxLength` and `TrailView.Of(trail)` instead of `TrailStore.View`; `WriteMode`; exceptions and `ProblemCode`; the pipeline; `ScenarioName`. The question length limit moves from `QuestionAnswering.MaxQuestion` to `AskQuestion.Command.MaxQuestionLength`: the validator, the handler and the `Request` attribute in Api use it.

Layout of `Atlas.Api`:

```
Atlas.Api/
  Program.cs
  Features/
    Questions/
      AskQuestion/        Endpoint.cs, Request.cs
      AskNextQuestion/    Endpoint.cs
      GetQuestion/        Endpoint.cs
      ListQuestions/      Endpoint.cs
    Sky/GetSky/           Endpoint.cs
    Stars/GetKnowledge/   Endpoint.cs
    Travel/
      FlyTo/              Endpoint.cs, Request.cs
      GetTrail/  GoBack/  Endpoint.cs
      SessionTrailStore.cs
  Platform/
    Setup.cs              AddAtlasPlatform
    Endpoints/            IEndpoint, EndpointRegistration, ProblemResponses, WriteModeExtensions
    Errors/               AtlasExceptionHandler, Problems, ProblemTable, ProblemInfo
    IXmlDocs.cs, XmlDocs.cs, XmlDocsOperationTransformer.cs   (not touched)
```

The namespace of an endpoint is `Atlas.Api.Features.<Feature>.<Scenario>`; it takes the command with `using Atlas.Application.Features.<Feature>.<Scenario>;`. The scenario folder in Api holds only `Endpoint.cs` and `Request.cs`. The `.csproj` of Application loses `FrameworkReference Microsoft.AspNetCore.App`, the implicit web `using`s and `InterceptorsNamespaces`; the `Microsoft.Extensions.*` packages that used to come with the platform (logging with its generator, DI) come through EF Core and MediatR; an explicit reference to them gives NU1510, so only `Microsoft.Extensions.Options.ConfigurationExtensions` is named explicitly, in Infrastructure.

**2. Visibility: `public`, not `InternalsVisibleTo`.** The `Command` and `Query` of each scenario and the types they return are `public`. `ITrailStore` too: Application declares it, Api implements it. Handlers, validators, `IQuestionAnswering` and pipeline steps stay `internal`. The basis is the standard's rule (§2): `public` is the contract between assemblies; the command and the query are now sent by another assembly, and that is the contract. `InternalsVisibleTo("Atlas.Api")` would open all internals of Application to the host, and the boundary would stop being checked by the assembly. As a side effect CS1591 starts requiring a description for commands and queries — until now only review checked it. `InternalsVisibleTo` remains only for `Atlas.Tests`.

**3. Schema names and `operationId`s do not change.**
- `operationId` is `.WithName(nameof(AskQuestion))`: `nameof` takes the name of the scenario's namespace. In Api the folder is named the same way; the value is the same.
- The schema name is `ScenarioName.Of(type)` + the type name (`Setup.SchemaReferenceId`). Now `ScenarioName` knows only the root `Atlas.Application.Features.`; `Request` in `Atlas.Api.Features.Questions.AskQuestion` would get the bare name `Request`, and the document would not build. New rule: a scenario is the fifth segment of a namespace of the form `Atlas.<Assembly>.Features.<Feature>.<Scenario>`, in any assembly of the service. `ScenarioName` stays in `Application/Common` (the pipeline log uses it too). Responses lie in the feature's folder, not the scenario's, and their names do not change.
- **A scenario name is unique across all features** (added on 13 December 2026 after GPT's blind check). The `operationId` and the schema name come from the scenario folder name alone, without the feature: two scenarios of the same name in different features would give one `operationId` and one schema name. The architecture test `Scenario_names_are_unique_across_features` (`Atlas.Tests/Platform/ArchitectureTests.cs`) holds the rule.
- The order of paths in `v1.json` is by the full name of the endpoint's type; all nine change the same prefix, the order is kept. The tag of operations is set by the group (`ApplicationName`); it does not depend on where the type sits.
- Descriptions: `XmlDocsOperationTransformer` reads the comments file of the assembly where the endpoint method and the body type lie — now `Atlas.Api.xml`. If Microsoft's generator itself starts to substitute texts for the endpoints of its own assembly, the difference in `description` and `summary` is reviewed by eye and named in the commit message; the structure is checked by the procedure (point 6).

**4. Errors — in one assembly.** Application knows *what* happened: `AtlasException`, six exceptions, `ProblemCode`. Api knows *how it looks in HTTP*: `ProblemTable` (code → `status`, `title`, `type`), `ProblemInfo`, `AtlasExceptionHandler`, `Problems.Customize` (errors of parsing the body and the framework's responses → `invalid-input`, `not-found`, `unexpected`). Previously the table and the ProblemDetails setup lay in Application, and the exception handler in Api; now a change of the error format touches one folder, `Atlas.Api/Platform/Errors`. `ProblemCode` stays in Application: the exception carries a code, not an HTTP status.

**5. Findings of Fable's review (TD-12): what goes with this change.**

| Finding | Decision |
|---|---|
| Errors in two assemblies | now, point 4 |
| `IQuestionReader` — a shim with one consumer | now: the LINQ goes to the `GetQuestion` handler, the interface and the class are deleted (standard, §13) |
| `IQuestionAnswering.Attach(IAtlasDb db, …)` | now: `QuestionAnswering` gets `IAtlasDb` through the constructor, the parameter is removed; the context per request is one, the dry run does not change |
| `Atlas.Infrastructure` references ASP.NET Core and does not use it | now: the reference is removed; only `Microsoft.Extensions.Options.ConfigurationExtensions` is named explicitly, the rest comes through EF Core |
| No architecture tests | now, `Atlas.Tests/Platform/ArchitectureTests.cs`: Domain, Application and Infrastructure do not reference `Microsoft.AspNetCore.*`; a query handler does not take `IAtlasDb` and `IWriteTransactions`; a scenario file does not name another scenario's folder (from another feature — only the types of its shared folder); each endpoint in Api has a scenario folder in Application with the same path. No library is installed for this: reflection and reading of sources, as in `StyleTests` |
| The error body has `errors` and `traceId`, and B001 (clarification 4) says "without additional fields" | now, as the last separate commit: this is the only change of behaviour. `v1.json` does not change — the `ProblemDetails` schema has no such fields. The sky does not read them (checked in `src/sky/src`). A separate commit is easy to cancel |
| `StyleTests` skips a multi-line expression body | waits, together with TD-15: a reliable check is by the syntax tree, and that is a new package in the tests and a separate decision. The two known skips (`QuestionAnswering.View`, `Problems.AddAtlasProblems`) are fixed by hand now — these files are open anyway |

Still waiting as before: TD-11 (long methods), TD-13 (`migrate` behind interfaces), TD-14 (queries in a loop), TD-15 (framework headers and error codes).

**6. Order of commits.** Each builds without warnings, passes all tests on a freshly re-created `atlas_test`, and leaves `v1.json` unchanged.

1. A clean-up inside Application: without `IQuestionReader`; `QuestionAnswering` with `IAtlasDb` in the constructor; two expression bodies — as blocks; architecture tests that are already true (the query entrance into the database, other scenarios' folders).
2. Preparing the contract: `Command` and `Query` — `public`; `ITrailStore` — `public` with `MaxLength`; `TrailView.Of`; `Command.MaxQuestionLength`; `ScenarioName` recognises both assemblies (with a unit test).
3. Errors — into `Atlas.Api/Platform/Errors`.
4. The session trail — `Atlas.Api/Features/Travel/SessionTrailStore.cs`.
5. Endpoints, `Request.cs`, `IEndpoint`, `AddValidation()` — into `Atlas.Api`; Application without `FrameworkReference`; architecture tests about ASP.NET Core and about the mirror of folders. In one commit: the validation generator must see the endpoints and `AddValidation()` together.
6. Infrastructure without ASP.NET Core.
7. The error body without `errors` and `traceId`; `ProblemBodyTests` expect exactly four fields.
8. Documents: the debt register, the B001 plan ("Deviations"), the `backend` skill, `CLAUDE.md`, the English versions of this ADR and of the standard.

Check after each: `dotnet build src/Atlas.slnx` — 0 warnings; all tests; `v1.json` — as below; `migrate --compare` — no differences. Review — under article 18 and §99.

What each check of `v1.json` proves (made precise on 13 December 2026 after GPT's blind check). The build writes `src/Atlas.Api/openapi/v1.json` anew. `ContractTests` compare what the service serves with that file — the output of the same build: the test proves the file in the working tree was rebuilt, not that the contract is unchanged. `git diff --exit-code src/Atlas.Api/openapi/v1.json` compares with the index: once the changed file is staged or committed, it is empty. The real guard is to compare the freshly built `v1.json` with the parent commit's version: before committing, `git diff HEAD -- src/Atlas.Api/openapi/v1.json` (or `git show HEAD:src/Atlas.Api/openapi/v1.json` and a comparison); after, `git diff HEAD~1 -- src/Atlas.Api/openapi/v1.json`. The difference must be empty (in commit 5 only a difference in descriptions is allowed, if it appears), and review looks at it.

**What does not break.** The dry run and `ForceDry`: `WriteMode` and `DryRunBehavior` stay in Application; the endpoint still writes `dry` into `WriteMode` before the command is sent. Endpoints that call the AI still pass `ApplicationStopping` (§60). The order of pipeline steps and the two layers of input validation (addendum 1) are as before: the attributes — on `Request` and the endpoint parameters in Api, the validators — next to the command in Application.

## Addendum 3 — a use case in one file (§141)

The author (§141): «Command, Query, Validator и их Handler можно писать в одном файле я же говорил что это исключение» — he named the exception in §85 and it was lost with §97. Stronger than the text above: in `Atlas.Application` a use case's command or query, validator, handler, response and helper records **may** lie in one file `Command.cs` or `Query.cs`; everything else is one type per file; the endpoint and the request body stay in `Atlas.Api`. A permission, not a requirement: existing use cases are not rewritten. The architecture test recognises a use case folder by `Command.cs`, `Query.cs` or `Endpoint.cs`, so with the use case file under these names it does not change.

**Later (§142, TD-30, 13 December 2026).** The author told us to rework the existing use cases: all ten are laid out this way. A new use case follows the same layout — the assistant's choice (§41), the author may cancel it. A response named in the API contract (`QuestionSummary`, `SkySnapshot`, `ConstellationInfo`) stays in the feature folder: the namespace of a use case folder would add its name to the OpenAPI schema name.

## Rejected

- ~~Endpoints in `Atlas.Api`, handlers in `Atlas.Application`~~ — rejection lifted: the author chose exactly this (§104, addendum 2).
- `InternalsVisibleTo("Atlas.Api")` instead of `public` for commands and queries: it would open the handlers, validators and slice services to the host, and the assembly boundary would stop checking anything (addendum 2).
- The session trail in `Atlas.Infrastructure`: then Infrastructure would pull in ASP.NET Core for one class.
- Application without EF Core, only its own repositories: a repository per entity for one developer is ceremony. LINQ over a `DbSet` behind a context interface gives the same boundary. The accepted cost (recorded on 13 December 2026 after GPT's blind check): through `IAtlasDb` the handlers depend on EF Core semantics — `DbSet`, change tracking, translation of LINQ into SQL; the store cannot be replaced without touching the handlers. `ISubmissionReader` shows the other way, a port per operation. Reconsider when a second store appears or handlers must be tested without PostgreSQL.
- Draft entities in Domain: the reloaded layer and the service representation `name_lookup` are not the author's domain.
- A separate `Atlas.Contracts` assembly for response types: responses belong to slices (code standard, §3), and there is no second .NET client.
- Keeping the old name `Atlas.Service` in OpenAPI: it already belongs to the probe, and the title and tags are not the contract.

## Consequences

- A new rule is visible in the assemblies: Domain cannot reference EF Core, Application — Npgsql and Infrastructure.
- More files: a scenario of one file becomes a folder of three to five. This is the price the author chose.
- `Atlas.Application` and `Atlas.Infrastructure` do not know ASP.NET Core **[D, §104]**; the assembly and the architecture test hold this. The cost: a scenario lies in two assemblies — in folders with the same path.
- Together with TD-01 the following are corrected: `.claude/launch.json` (the `product*` configurations point to `src/Atlas.Api`, the recorded answers — `src/Atlas.Tests/replay`), `src/sky/package.json` (the path to the OpenAPI description — the sky session), `CLAUDE.md` and the `db-design` skill (running `migrate`), the service code standard (version 0.3).

## When to revisit

- A second .NET client or a second host appears — then a separate contracts assembly.
- Fable or GPT finds a flaw in the structure during a check — this ADR is revised.
