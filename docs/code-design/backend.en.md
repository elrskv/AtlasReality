# Code design of the service

- **Version:** 0.3
- **Status:** version 0.2 was accepted by the assistant after the blind GPT cross-check (constitution article 18, §88). Version 0.3 (layout by ADR 0008, comments, style) — check under §99: Opus review on 9 December; **GPT has not checked, Fable has not checked**. In force until the author cancels it. Disagreements of substance go to the author in one line. The author's decisions are marked **[D]** with a reference to the discussion paragraph; the rest are hypotheses
- **Date:** 8 December 2026; version 0.3 — 9 December 2026
- **Russian version:** [`backend.ru.md`](backend.ru.md)

How the service code is written in .NET. Why it is built this way is in [ADR 0001–0005](../adr/README.md). The schema rules are in [`../db-design/standards.en.md`](../db-design/standards.en.md).

The document is written for a developer: common knowledge is not explained; only what was chosen in this project is written down.

## 1. Foundation

Named by the author **[D, §63]**: .NET 11, Feature Slice, MediatR, EF Core, CQRS (command and query), Minimal API with convenient endpoint registration, `IDistributedCache`, SOLID as needed, no anti-patterns. MediatR is version 12.5.0, the last free one **[D, §67]**; in `Directory.Packages.props` it is pinned exactly, `[12.5.0]` ([ADR 0005](../adr/0005-mediator-library-license.en.md)).

Three rules from which the rest follows:

1. **A use case is the unit of code.** Everything one use case needs lives in one folder: the command or query, the handler, the endpoint, the input — one type per file **[D, §97]**. To understand a use case you do not have to walk through the assemblies.
2. **Our own services go behind interfaces and through the constructor [D, §97].** There is no `new` of a service in the code; `static` — only a pure utility without dependencies (text cleaning, parsing the AI's answer, the reconciliation rule). A new class is created only when one cannot do without it.
3. **Repetition is cheaper than a wrong shared abstraction.** Shared code appears after the second repetition, when it is clear what exactly is shared.

Code and comments are in English **[D, §31]**.

## 2. Layout

Four assemblies and tests **[D, §97]**; the structure — [ADR 0008](../adr/0008-backend-assemblies-and-style.en.md).

```
src/
  Atlas.slnx
  Directory.Build.props         net11.0, nullable, warnings as errors, analyzers
  Directory.Packages.props      package versions in one place
  .editorconfig
  Atlas.Domain/                 entities, codes, pure rules; not a single package
  Atlas.Application/
    Features/
      Questions/
        AskQuestion/            Command.cs, Handler.cs, Endpoint.cs, Request.cs
        GetQuestion/            Query.cs, Handler.cs, Endpoint.cs
        QuestionView.cs         shared within the feature
      Stars/  Sky/  Travel/
    Common/                     command and query markers, pipeline, exceptions, IEndpoint, text cleaning
  Atlas.Infrastructure/
    Persistence/                two DbContexts, configurations, migrations, the migrate command, dry run
    Readers/                    reading on SQL PostgreSQL behind the Application interfaces
    Ai/                         claude -p and replay
  Atlas.Api/                    Program.cs, service wiring, exception handler, Swagger, wwwroot, openapi/
  Atlas.Tests/
```

- References: Domain depends on nothing of ours; Application → Domain; Infrastructure → Application, Domain; Api → Application, Infrastructure. A violation does not compile.
- Application does not know PostgreSQL SQL or Npgsql: LINQ over `DbSet` goes through `IAtlasDb` and `IAtlasReadDb`; everything that writes SQL by hand goes into `Infrastructure/Readers`.
- A slice does not reference another slice. Shared code of a feature lies in the feature's folder (`Features/Questions/QuestionView.cs`); code shared by all features goes to `Application/Common`. A reader two slices use (`IKnowledgeReader` — knowledge and the flight) is an interface in Application; its implementation with SQL is in `Infrastructure/Readers`. The trail (`ITrailStore` — the flight and the sky) is a session, not SQL: its interface and implementation are in `Application/Features/Travel`.
- `public` is the contract between assemblies (an interface that one declares and another implements; exceptions) and what the host and tools need: types that a public interface returns (`QuestionView`, `SkySnapshot`), the registration of an assembly (`DataSetup`, `AiSetup`), the EF Core contexts (the `migrate` command and the migration tool take them). The rest is `internal`; tests see `internal` through `InternalsVisibleTo`, `public` is not added for the tests' sake. Each assembly registers itself: `AddAtlasApplication()` (handlers, endpoints, input validation — `AddValidation()` is here, because the validation generator sees only the endpoints of its own assembly), `AddAtlasInfrastructure()` (contexts, readers, AI); `Atlas.Api` only calls them.
- A read that a command's write depends on goes through the writing entry point (a flight: whether a visit row already exists — under the star lock). The shared readers (`KnowledgeReader`, `NameReconciler`) go through `AtlasReadDbContext` today, which leads to the main database. A write depends on them: `KnowledgeReader` resolves merges and gives the knowledge number the flight locks and writes the visit for, and reconciliation decides whether to make a new knowledge. So before a replica is connected they move to the writing entry point (ADR 0002, Consequences); only the answer's fields may be read from a replica, after the number for the write is settled.
- `Application/Common` is not a dumping ground: only what every slice uses and what knows nothing about the domain goes there.
- There are no `Helpers`, `Utils`, `Services`, `Managers` folders.

## 3. A slice

A use case is a folder, a type is a file **[D, §97]**. The folder name is a verb and a noun: `AskQuestion`, `GetKnowledge`, `WriteCard`. In the folder — `Command.cs` or `Query.cs`, `Handler.cs`, `Endpoint.cs`, `Request.cs` (if the endpoint has a body), `Validator.cs` (if the command has input rules, §6) and a response, if it is needed only by this use case.

A sketch of a query:

```csharp
// Features/Questions/GetQuestion/Query.cs
namespace Atlas.Application.Features.Questions.GetQuestion;

/// <summary>Reads an asked question with its route and next questions.</summary>
internal sealed record Query(int Id) : IQuery<QuestionView>;

// Features/Questions/GetQuestion/Handler.cs
/// <summary>Reads the question through the shared reader; a missing one is 404 not-found.</summary>
internal sealed class Handler(IQuestionReader questions) : IQueryHandler<Query, QuestionView>
{
    public async Task<QuestionView> Handle(Query query, CancellationToken ct)
    {
        var question = await questions.ReadAsync(query.Id, ct);
        return question ?? throw new NotFoundException($"Вопроса {query.Id} нет.");
    }
}

// Features/Questions/GetQuestion/Endpoint.cs
/// <summary>GET /api/questions/{id}: the question as it was answered.</summary>
internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/questions/{id:int}", GetAsync)
            .WithName("GetQuestion")
            .ProducesProblems(StatusCodes.Status404NotFound);
    }

    private static async Task<Ok<QuestionView>> GetAsync(int id, ISender sender, CancellationToken ct)
    {
        var question = await sender.Send(new Query(id), ct);
        return TypedResults.Ok(question);
    }
}
```

- The request and response types belong to the slice or the feature. Entities are not exposed outside.
- The handler is `internal sealed`. Dependencies come through the primary constructor, as interfaces.
- The endpoint is a named method, not a long lambda: so it reads well and is described in OpenAPI.

## 4. Commands and queries

Our own marker interfaces on top of the mediator library ([ADR 0002](../adr/0002-mediator-and-cqrs.en.md)):

```csharp
public interface ICommandBase;   // the marker DryRunBehavior tests: a command, whatever its response
public interface ICommand<out TResponse> : IRequest<TResponse>, ICommandBase;
public interface IQuery<out TResponse> : IRequest<TResponse>;

public interface ICommandHandler<in TCommand, TResponse> : IRequestHandler<TCommand, TResponse>
    where TCommand : ICommand<TResponse>;
public interface IQueryHandler<in TQuery, TResponse> : IRequestHandler<TQuery, TResponse>
    where TQuery : IQuery<TResponse>;
```

| | Command | Query |
|---|---|---|
| Way into the database | `IAtlasDb` (a shared reader — `IAtlasReadDb`, see §2) | `IAtlasReadDb` |
| Writes | yes | **never** |
| Transaction | one per command, around the write only | none |
| Dry run | transaction rollback | does not apply |
| Returns | what the page will show right after the write | the whole response, as a projection |

- The markers are thin wrappers over MediatR 12.5.0: by the marker the pipeline tells a command from a query, and the dry run depends on that (ADR 0002). The database entrance is a convention: a command handler takes `IAtlasDb`, a query handler `IAtlasReadDb` or a reader; the types do not check it, review does. This is also said in the comment to them in the code (TD-07).
- The handlers and messages of slices depend only on these marker interfaces, not on the library directly. The library is visible in `Application/Common` and in `Program.cs` — and in one endpoint parameter, `ISender`: replacing the library touches one line per endpoint, and no wrapper of our own is made for that.
- A handler does not call another handler through the mediator. Logic shared by two use cases is a rule in `Domain` or a service behind an interface.
- Pipeline behaviors are cross-cutting only, in order: logging, input validation, the dry run. A pipeline behavior needed by one slice lives in the slice.
- Input validation — FluentValidation **[D, §101]**: `Validator.cs` in the scenario folder, the rules of the command without the database and external systems; a rejection is `InvalidInputException`. Minimal API attributes stay at the boundary — they set the shape of the request and the OpenAPI schema (ADR 0008, addendum 1).
- Mediator notifications (`INotification`) are not used until there is an event that two parties subscribe to.

## 5. Endpoints

```csharp
public interface IEndpoint
{
    static abstract void Map(IEndpointRouteBuilder app);
}
```

- `Program.cs` wires up all endpoints in one line: `app.MapEndpoints()` finds the `IEndpoint` implementations in the assembly. A new slice does not edit shared files **[D, §63: convenient registration]**.
- An endpoint is thin: accept the input, send it to the mediator, translate the response into HTTP. There is no logic in it.
- All endpoints are under `/api`. Plural nouns, the id in the path: `/api/questions/{id}`, `/api/knowledge/{id}/card`.
- JSON is in `camelCase`. Return types are `TypedResults` and `Results<…>`: the OpenAPI description is built from them.
- An error is `ProblemDetails` (RFC 9457), one format for the whole service. API documentation is kept through Swagger **[D, §102]**: the Swagger UI page over the same `/openapi/v1.json` (B001, version 1.1, clarification 1); each endpoint has a description, parameters, response codes and examples. The page is `/swagger`, package `Swashbuckle.AspNetCore.SwaggerUI` `[11.0.1]` (MIT; the interface only, the Swashbuckle generator is not installed), open in every environment (TD-06). The assistant's choice: the XML-comment generator of Microsoft.AspNetCore.OpenApi does not see the `internal` endpoint methods in `Atlas.Application`, so an operation transformer `XmlDocsOperationTransformer` in `Atlas.Api/Platform` carries the texts into the description; it reads the `.xml` files next to the assemblies. `.WithSummary` and `[Description]` are not used: the text lives in one place, the comment. B001 criterion 8a is checked by `DocumentationTests`.

## 6. Errors and input validation

- **An error is an exception [D, §97].** "Not found", "invalid input", "nothing behind" and AI errors are exceptions from `Application/Common/Errors`, one per ProblemDetails code (ADR 0008). The handler returns a response, not a `Result<T>`.
- **One exception handler** in `Atlas.Api` (`IExceptionHandler`) turns them into `ProblemDetails` with the same `type` and `detail`; an unknown exception becomes 500 `unexpected`, goes to the log in full, and outward without details. A `catch (Exception)` that swallows the error is forbidden.
- An outcome that is not an error (the first entry into a star or not) is a value in the response.
- AI errors (B001, clarification 5): unavailable — 502 `ai-unavailable`, answered in the wrong shape — 502 `ai-bad-answer`, no answer within 180 seconds — 504 `ai-timeout`; anything else unexpected — 500 `unexpected`.
- Input is checked in three layers, each with its own job. Shape (required, length, range) — attributes on entry to the endpoint, the built-in Minimal API validation; they also shape the OpenAPI schema. Rules of the command that need no database (the question is not empty after cleaning, the number is in range) — `Validator.cs` on FluentValidation **[D, §101]**; a validator sees only what the attributes let through. Rules that need the database (no such knowledge, nothing behind) — in the handler. A body that cannot be read is 400 `invalid-input` too, in every environment.
- Text from a human is cleaned once, on input: control characters, truncation by length without splitting a surrogate pair (a finding of probe 017).

## 7. EF Core

The schema rules are in the database standard. Here — only code.

- The handler works with `DbSet` through `IAtlasDb` or `IAtlasReadDb` — the context interfaces from Application (ADR 0008). There is no generic repository and no "unit of work" of our own ([ADR 0003](../adr/0003-data-access-ef-core.en.md)).
- Reading is a `Select` projection straight into the response. `Include` is not used in read queries.
- The reading context is without tracking as a whole (`UseQueryTrackingBehavior(NoTracking)`); `SaveChanges` is forbidden in it.
- Entity configuration is in `IEntityTypeConfiguration<T>`, one file per entity. There are no data annotation attributes on entities.
- Codes are stored as snake_case text: an `enum` in C#, `HasConversion<SnakeCaseEnumConverter<TEnum>>` and a `check` constraint built from the same codes (`CheckSql`). A bare `HasConversion<string>` writes the member name (`AiCreated`), and the constraint rejects it.
- Hand-written SQL is `FromSql` or `SqlQuery<T>` with interpolation (it yields parameters). `FromSqlRaw` with string concatenation is forbidden.
- No lazy loading. A query in a loop is an error.
- `async` only; the `CancellationToken` reaches every database call.
- The command's transaction is one `SaveChangesAsync` call at the end of the handler: EF Core wraps it in a transaction itself. The pipeline does not open a transaction around the whole handler — it would be held while the AI answers (section 8). The dry run is a pipeline behavior that gives the handler a write that rolls back instead of committing. If a write needs more than one statement (a flight: a lock on the star, a check, an insert), the handler takes a transaction from `IWriteTransactions.BeginAsync()` (ADR 0008): an `await using` transaction, `LockAsync(kind, number)` for the lock, `CommitAsync()` at the end. In a dry run `CommitAsync` does nothing — the pipeline step rolls back; a transaction closed without `CommitAsync` (including because of an exception) is rolled back.

## 8. The AI call

The seam: the `IAiGateway` interface, behind it — the `claude -p` command (the author's decision on generation under the subscription) and the `replay` mode with responses from files.

- **The AI is called outside the database transaction.** First the AI's response (7–8 seconds), then one short write transaction. A use case is one AI call and one transaction (a conclusion of probe 017).
- **The AI's answer is not tied to the connection [D, §60].** A command that calls the AI runs not under the request's cancellation token but under the application-stopping token: the phone has disconnected — the answer is still completed and written.
- An AI call is written to `atlas.generation` (model, prompt version, time, raw response) in the same transaction as its result. A timeout, an unavailable AI and an answer of the wrong shape are not written to the database (B001, clarification 5) — only to the service log; a dry run rolls the `generation` row back with everything else.
- The AI prompt texts are in `Ai/`, with a version number. The model is set explicitly.
- The AI's response is untrusted input: it is parsed strictly; a wrong shape is a clear error, not a crash.

## 9. Cache

- Only through `IDistributedCache` **[D, §52, §63]** ([ADR 0004](../adr/0004-distributed-cache.en.md)).
- Keys are built in one place (`Infrastructure/Cache/CacheKeys`), with a prefix and a version: `atlas:v1:<what>:<whose>` — when the code writes to the cache itself. The trail lives in the ASP.NET Core session, and the session stores itself in `IDistributedCache` under its own keys; the key inside the session is `trail`.
- Every entry has a lifetime. The cache can be lost at any second without harm to the data.
- Query responses are not cached in advance: measure first.

## 10. Settings and secrets

- Settings are typed (`IOptions<T>`) and validated at startup: a service with an invalid setting does not start.
- The repository is public: it contains no passwords, keys or home-network addresses. The database password is read from a file outside git, as now; the licence key — from an environment variable or the developer's secret store.
- A service that must not write (`ForceDry`) does not write, whatever the caller asks for (a finding of probe 017, §55). The guarantee rests on the rollback transaction: it opens on the first `SaveChangesAsync` or in `IWriteTransactions.BeginAsync()`. So any write that bypasses `SaveChangesAsync` (`ExecuteUpdateAsync`, `ExecuteDeleteAsync`, SQL), even a single statement, runs only inside a transaction from `IWriteTransactions.BeginAsync()`. Identity numbers handed out in a rolled-back transaction are not given back — which is why a dry run does not go to the working database either (article 25).

## 11. Small things we agree on once

- **One type per file [D, §85, §97].** There are no exceptions, not even for a use case. In tests, next to a test, its stand-in types may lie.
- The namespace follows the folder and is file-scoped; `sealed` and `internal` by default (the contract between assemblies is `public`, §2), `record` for messages.
- Scenario types are named the same way in every folder (`Command`, `Handler`, `Request`), so the log and diagnostics write the scenario name from the namespace, and the OpenAPI schema name is the scenario folder name plus the type name (`AskQuestionRequest`).
- `Nullable` is enabled, warnings are errors.
- Time goes through `TimeProvider`, not `DateTime.Now`. A point in time written to the database is set by the database itself. The exception is a moment the answer returns right after the write (`atlas.question.asked_at`): it is set through `TimeProvider` to the microsecond, as PostgreSQL stores it, so the answer matches what was written without reading it again.
- The log is structured: a template and parameters, no string interpolation.
- Formatting is `.editorconfig` and `dotnet format`; the rules below are checked by the build where possible.

## 11a. Comments [D, §96]

- An XML description (`/// <summary>`) — for every public type and member and every handler: what it does, which use case or spec item it serves. It also goes into the OpenAPI description. An endpoint method also has `<param>` for each path and query parameter, `<response code="…">` for each response code, and the request-body and 200-response types have an `<example>` with JSON (atlas content in an example is in Russian); the Swagger documentation is built from them (§102, §5). The example of a list is the example of its item. The compiler warning CS1591 (no description on a public member) is a build error from the comments commit (TD-05) on, except migrations. It sees only `public`; handlers, endpoints, commands and validators are `internal`, and their descriptions are checked by review, not by the build.
- Inside a method a comment stands before every non-obvious step: why it is so, what breaks otherwise, a reference to a decision (ADR, journal paragraph, spec clarification). Locks, transactions, SQL, the cancellation token and workarounds of library quirks are always commented.
- A comment does not retell the line of code ("increase the counter"). An outdated comment is worse than none: a code change must fix it too.

## 11b. Style

- Curly braces for every `if`, `else`, `for`, `foreach`, `while`, even for one line.
- An early exit instead of nesting: the check — a `throw` or a `return` at the start of the method.
- A method — up to 30 lines; a longer one is split into named steps.
- A LINQ chain and an endpoint-mapping chain — one call per line.
- An expression body (`=>`) — only if the body fits on one line.
- `var` — when the type is visible on the right; otherwise the type is written. Built-in types (`int`, `string`, `bool`…) are always written, even when visible on the right (the build checks this, `src/.editorconfig`).
- A boolean argument — with a name: `Load(trail, includeFog: true)`.
- `!` (null suppression) — only with a comment on why the value is not empty.
- A line — up to 140 characters.
- Rules that `.editorconfig` can check are enabled in it as warnings — that is, as build errors.

## 12. Tests

- **Tests run on a copy of the reference database [D, §67].** Which database is the reference one, the author will decide when version 1 is released. Until then — a copy of the present database: the schemas `atlas` and `draft`, without the probe schemas.
- **Tests do not go to the working database [D, §35].** The check is positive, in two steps: before the first connection — the name `atlas_test`; before the first write — the copy mark, a database comment that only `New-Copy.ps1` sets. A working database renamed to `atlas_test` has no mark, and the tests do not run on it. No separate PostgreSQL role for tests: the PC has one database user.
- **The main test is a whole use case:** an HTTP request to a running service (`WebApplicationFactory`), PostgreSQL with a copy of the database, the AI from `replay` files.
- Every test sees the database as it was before it. A test talks to the service over HTTP and they share no transaction, so changes are not rolled back but removed: tests run one at a time, before a test the largest row number of every `atlas` table is remembered, afterwards every newer row is deleted (`RowWatermark`, plan B001). Rows that were in the copy are never changed by tests: a scenario that changes a row (a next question fills in a suggested one) creates that row itself first. A test waits for the answer to each of its commands before the cleanup — a command with the AI finishes writing even after the client leaves. If an answer was not waited for (a timeout, a cancellation), the run on that copy counts as dirty: the final run goes only on a copy recreated by `New-Copy.ps1`. Two runs never share a copy: a run holds the lock `pg_try_advisory_lock(2, 0)`. The copy is made from the PostgreSQL template database `atlas_seed` (`src/tools/New-Copy.ps1`).
- A unit test is for pure logic with many cases: name reconciliation, normalisation, parsing the AI's response.
- There are no fakes (`mock`) for `DbContext`.
- A test is named after the behaviour: `Asking_a_question_stores_the_route`.
- A spec acceptance criterion that can be checked automatically gets a test.

## 13. Anti-patterns

Excluded **[D, §63]**. The list is the assistant's proposal.

| We do not do | Instead |
|---|---|
| A generic repository and a "unit of work" on top of EF Core | `IAtlasDb` or `IAtlasReadDb` in the handler — the `DbContext` behind an interface (§7) |
| A pass-through `XxxService` that only forwards the call | The handler does the work itself |
| AutoMapper and the like | An explicit projection in `Select` |
| An interface to a write, a response or a pure utility | An interface on a service — on the thing that does the work and has dependencies [D, §97] |
| A handler calling a handler through the mediator | A shared function in `Domain` |
| `Result<T>` and a manual `IsOk` check | An exception from `Common/Errors` and one handler [D, §97] |
| `catch (Exception)` without rethrowing | One handler per application |
| `.Result`, `.Wait()`, `async void` | `await` all the way to the top |
| `IServiceProvider` in a handler, static mutable state | Dependencies through the constructor |
| An entity in an endpoint's response | The slice's response type |
| `Include` and a query in a loop when reading | A projection, one query |
| Logic in `Program.cs` or in an endpoint | A handler |
| A setting, flag or extension point "for the future" | Add it when it is needed |
| Building SQL by concatenating strings | Parameters |

SOLID as needed **[D, §63]** — as the assistant reads it:

- **One reason to change** — a slice has exactly one by construction.
- **Open for extension** — new behaviour arrives as a new slice or a pipeline behavior, not by editing someone else's code.
- **Narrow interfaces and dependence on abstractions** — at each of our own services [D, §97]; an interface is narrow by what the slices need.
- Inheritance is not used for code reuse.

## 14. What to check before handing over code

- [ ] The use case is a folder in `Features/<Feature>/`, one type per file; the change did not touch shared files; assembly references are not broken.
- [ ] A query does not write; a command returns what the page needs.
- [ ] Slice types go outside, not entities.
- [ ] Reading is by projection, without `Include` and without queries in a loop.
- [ ] The AI is called outside the transaction; the write is a single transaction together with the `generation` row; a write that bypasses `SaveChangesAsync` runs in a `IWriteTransactions.BeginAsync()` transaction.
- [ ] Errors are exceptions from `Common/Errors`; outward — `ProblemDetails`; services are interfaces, passed through the constructor.
- [ ] Comments per §11a; style per §11b.
- [ ] No secrets and no home-network addresses.
- [ ] There is a test of the use case; tests run on a copy of the database, not on the working one.
- [ ] Nothing from the anti-pattern table.

## Open

- How the copy of the database for tests is made and how long it takes.
- When the database becomes the reference one — the author will decide when version 1 is released (§67).
- ~~Our own `Result<T>` or a ready-made library~~ — decided: exceptions (§97, ADR 0008).
- Finding the `IEndpoint` implementations: reflection at startup or a code generator.
- Whether architecture tests are needed (forbidding slice-to-slice references), or review is enough.
