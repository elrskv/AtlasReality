# Code design of the service

- **Version:** 0.2
- **Status:** accepted by the assistant after the blind GPT cross-check (constitution article 18, §88); in force until the author cancels it. Disagreements of substance go to the author in one line. The author's decisions are marked **[D]** with a reference to the discussion paragraph; the rest are hypotheses
- **Date:** 8 December 2026
- **Russian version:** [`backend.ru.md`](backend.ru.md)

How the service code is written in .NET. Why it is built this way is in [ADR 0001–0005](../adr/README.md). The schema rules are in [`../db-design/standards.en.md`](../db-design/standards.en.md).

The document is written for a developer: common knowledge is not explained; only what was chosen in this project is written down.

## 1. Foundation

Named by the author **[D, §63]**: .NET 11, Feature Slice, MediatR, EF Core, CQRS (command and query), Minimal API with convenient endpoint registration, `IDistributedCache`, SOLID as needed, no anti-patterns. MediatR is version 12.5.0, the last free one **[D, §67]**; in `Directory.Packages.props` it is pinned exactly, `[12.5.0]` ([ADR 0005](../adr/0005-mediator-library-license.en.md)).

Three rules from which the rest follows:

1. **A use case is the unit of code.** Everything one use case needs lives in one file. To understand a use case you do not have to open five folders.
2. **An abstraction only at a real seam.** A seam is a place where the implementation really changes or is substituted in tests: the AI, the cache, the clock, an external process. `DbContext` is not a seam.
3. **Repetition is cheaper than a wrong shared abstraction.** Shared code appears after the second repetition, when it is clear what exactly is shared.

Code and comments are in English **[D, §31]**.

## 2. Layout

```
src/
  Atlas.slnx
  Directory.Build.props         net11.0, nullable, warnings as errors, analyzers
  Directory.Packages.props      package versions in one place
  .editorconfig
  Atlas.Service/
    Program.cs                  application wiring only
    Features/
      Questions/
        AskQuestion.cs          command
        GetQuestion.cs          query
      Knowledge/
      Trail/
      Sky/
    Domain/                     entities of the author's layer and the rules that belong to the data
    Data/
      AtlasDbContext.cs         writing
      AtlasReadDbContext.cs     reading, no tracking
      Configurations/
      Migrations/
    Ai/                         the AI call, prompt texts
    Platform/                   by folder: Endpoints, Messaging, Pipeline, Settings, Errors
    wwwroot/                    the sky
  Atlas.Service.Tests/
```

- One runnable project ([ADR 0001](../adr/0001-backend-application-shape.en.md)). The name `Atlas.Service` is a working name.
- A slice does not reference another slice. Shared things go to `Domain`, `Data`, `Ai` or `Platform`. The exception is a reader two slices use (in B001: `Stars/KnowledgeReader` for the knowledge and the flight, `Travel/TrailStore` for the trail and the sky): it lives in the owning slice, the other slice takes only the reader and its answer, and `Platform/Setup` registers it. Otherwise one read would be repeated or moved to `Domain` together with its SQL. A read that a command's write depends on goes through `AtlasDbContext` (a flight: whether a visit row already exists — under the star lock). The shared readers (`KnowledgeReader`, `NameReconciler`) go through `AtlasReadDbContext` today, which leads to the main database. A write depends on them: `KnowledgeReader` resolves merges and gives the knowledge number the flight locks and writes the visit for, and reconciliation decides whether to make a new knowledge. So before a replica is connected they move to the writing entry point (ADR 0002, Consequences); only the answer's fields may be read from a replica, after the number for the write is settled.
- `Platform` is not a dumping ground: only what every slice uses and what knows nothing about the domain goes there.
- There are no `Helpers`, `Utils`, `Common`, `Services`, `Managers` folders.

## 3. A slice

One file — one use case. The file and class name is a verb and a noun: `AskQuestion`, `GetKnowledge`, `WriteCard`.

A sketch of a query:

```csharp
namespace Atlas.Service.Features.Questions;

public static class GetQuestion
{
    public sealed record Query(int Id) : IQuery<Response?>;

    public sealed record Response(int Id, string Text, string Answer, IReadOnlyList<Step> Route);
    public sealed record Step(int Position, int KnowledgeId, string Title, string Reason);

    public sealed class Endpoint : IEndpoint
    {
        public static void Map(IEndpointRouteBuilder app) => app
            .MapGet("/api/questions/{id:int}",
                async Task<Results<Ok<Response>, ProblemHttpResult>> (int id, ISender sender, CancellationToken ct) =>
                    await sender.Send(new Query(id), ct) is { } response
                        ? TypedResults.Ok(response)
                        : new Failure(ProblemCode.NotFound, $"Вопроса {id} нет.").ToProblem())
            .WithName(nameof(GetQuestion))
            .ProducesProblems(StatusCodes.Status404NotFound);
    }

    internal sealed class Handler(AtlasReadDbContext db) : IQueryHandler<Query, Response?>
    {
        public Task<Response?> Handle(Query query, CancellationToken ct) => db.Questions
            .Where(q => q.Id == query.Id)
            .Select(q => new Response(q.Id, q.Text, q.Answer, q.Steps
                .OrderBy(s => s.Position)
                .Select(s => new Step(s.Position, s.KnowledgeId, s.Knowledge.Title, s.Reason))
                .ToList()))
            .SingleOrDefaultAsync(ct);
    }
}
```

- The request and response types belong to the slice. Entities are not exposed outside.
- The handler is `internal sealed`. Dependencies come through the primary constructor.
- When a slice grows, the file is split into parts inside the feature folder; the layout does not change.

## 4. Commands and queries

Our own marker interfaces on top of the mediator library ([ADR 0002](../adr/0002-mediator-and-cqrs.en.md)):

```csharp
public interface ICommand<out TResponse> : IRequest<TResponse>;
public interface IQuery<out TResponse> : IRequest<TResponse>;

public interface ICommandHandler<in TCommand, TResponse> : IRequestHandler<TCommand, TResponse>
    where TCommand : ICommand<TResponse>;
public interface IQueryHandler<in TQuery, TResponse> : IRequestHandler<TQuery, TResponse>
    where TQuery : IQuery<TResponse>;
```

| | Command | Query |
|---|---|---|
| Way into the database | `AtlasDbContext` (a shared reader — `AtlasReadDbContext`, see below) | `AtlasReadDbContext` |
| Writes | yes | **never** |
| Transaction | one per command, around the write only | none |
| Dry run | transaction rollback | does not apply |
| Returns | what the page will show right after the write | the whole response, as a projection |

- The handlers and messages of slices depend only on these marker interfaces, not on the library directly. The library is visible in `Platform` and in `Program.cs` — and in one endpoint parameter, `ISender`: replacing the library touches one line per endpoint, and no wrapper of our own is made for that.
- A handler does not call another handler through the mediator. Logic shared by two use cases is a function in `Domain` or a service at a seam.
- Pipeline behaviors are cross-cutting only: logging, the dry run. A pipeline behavior needed by one slice lives in the slice.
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
- An error is `ProblemDetails` (RFC 9457), one format for the whole service.

## 6. Errors and input validation

- **An expected outcome is not an exception.** "Not found", "invalid input", "already exists" are returned as a value: `null` for a simple "not found", a small `Result<T>` of our own when there are more than two outcomes. Translation into HTTP happens in one place.
- **An exception is for the unexpected.** It is caught by a single handler for the whole application, which writes it to the log and responds with `ProblemDetails`. A `catch (Exception)` that swallows the error is forbidden.
- AI errors (B001, clarification 5): unavailable — 502 `ai-unavailable`, answered in the wrong shape — 502 `ai-bad-answer`, no answer within 180 seconds — 504 `ai-timeout`; anything else unexpected — 500 `unexpected`.
- The shape of the input (required, length, range) is validated on entry to the endpoint, by the built-in Minimal API validation. Domain rules are in the handler.
- Text from a human is cleaned once, on input: control characters, truncation by length without splitting a surrogate pair (a finding of probe 017).

## 7. EF Core

The schema rules are in the database standard. Here — only code.

- The handler works with `DbContext` directly. There is no generic repository and no "unit of work" of our own ([ADR 0003](../adr/0003-data-access-ef-core.en.md)).
- Reading is a `Select` projection straight into the response. `Include` is not used in read queries.
- The reading context is without tracking as a whole (`UseQueryTrackingBehavior(NoTracking)`); `SaveChanges` is forbidden in it.
- Entity configuration is in `IEntityTypeConfiguration<T>`, one file per entity. There are no data annotation attributes on entities.
- Codes are stored as snake_case text: an `enum` in C#, `HasConversion<SnakeCaseEnumConverter<TEnum>>` and a `check` constraint built from the same codes (`CheckSql`). A bare `HasConversion<string>` writes the member name (`AiCreated`), and the constraint rejects it.
- Hand-written SQL is `FromSql` or `SqlQuery<T>` with interpolation (it yields parameters). `FromSqlRaw` with string concatenation is forbidden.
- No lazy loading. A query in a loop is an error.
- `async` only; the `CancellationToken` reaches every database call.
- The command's transaction is one `SaveChangesAsync` call at the end of the handler: EF Core wraps it in a transaction itself. The pipeline does not open a transaction around the whole handler — it would be held while the AI answers (section 8). The dry run is a pipeline behavior that gives the handler a write that rolls back instead of committing. If a write needs more than one statement (a flight: a lock on the star, a check, an insert), the handler takes the transaction from `DryRunInterceptor.BeginAsync`: in a dry run it is the rollback transaction, and the handler cannot commit it — the method returns null.

## 8. The AI call

The seam: the `IAiGateway` interface, behind it — the `claude -p` command (the author's decision on generation under the subscription) and the `replay` mode with responses from files.

- **The AI is called outside the database transaction.** First the AI's response (7–8 seconds), then one short write transaction. A use case is one AI call and one transaction (a conclusion of probe 017).
- **The AI's answer is not tied to the connection [D, §60].** A command that calls the AI runs not under the request's cancellation token but under the application-stopping token: the phone has disconnected — the answer is still completed and written.
- An AI call is written to `atlas.generation` (model, prompt version, time, raw response) in the same transaction as its result. A timeout, an unavailable AI and an answer of the wrong shape are not written to the database (B001, clarification 5) — only to the service log; a dry run rolls the `generation` row back with everything else.
- The AI prompt texts are in `Ai/`, with a version number. The model is set explicitly.
- The AI's response is untrusted input: it is parsed strictly; a wrong shape is a clear error, not a crash.

## 9. Cache

- Only through `IDistributedCache` **[D, §52, §63]** ([ADR 0004](../adr/0004-distributed-cache.en.md)).
- Keys are built in one place (`Platform/CacheKeys`), with a prefix and a version: `atlas:v1:<what>:<whose>` — when the code writes to the cache itself. The trail lives in the ASP.NET Core session, and the session stores itself in `IDistributedCache` under its own keys; the key inside the session is `trail`.
- Every entry has a lifetime. The cache can be lost at any second without harm to the data.
- Query responses are not cached in advance: measure first.

## 10. Settings and secrets

- Settings are typed (`IOptions<T>`) and validated at startup: a service with an invalid setting does not start.
- The repository is public: it contains no passwords, keys or home-network addresses. The database password is read from a file outside git, as now; the licence key — from an environment variable or the developer's secret store.
- A service that must not write (`ForceDry`) does not write, whatever the caller asks for (a finding of probe 017, §55). The guarantee rests on the rollback transaction: it opens on the first `SaveChangesAsync` or in `DryRunInterceptor.BeginAsync`. So any write that bypasses `SaveChangesAsync` (`ExecuteUpdateAsync`, `ExecuteDeleteAsync`, `ExecuteSqlAsync`), even a single statement, runs only inside a transaction from `BeginAsync`. Identity numbers handed out in a rolled-back transaction are not given back — which is why a dry run does not go to the working database either (article 25).

## 11. Small things we agree on once

- **One type per file [D, §85].** The exception is a use case file: next to the handler lie its command or query, its response and helper records. Tests likewise: next to a test, its stand-in types.
- The namespace follows the folder and is file-scoped; `sealed` and `internal` by default, `record` for messages.
- `Nullable` is enabled, warnings are errors.
- Time goes through `TimeProvider`, not `DateTime.Now`. A point in time written to the database is set by the database itself. The exception is a moment the answer returns right after the write (`atlas.question.asked_at`): it is set through `TimeProvider` to the microsecond, as PostgreSQL stores it, so the answer matches what was written without reading it again.
- The log is structured: a template and parameters, no string interpolation.
- A comment explains "why", not "what". A reference to a decision is by ADR number or paragraph number.
- Formatting is `.editorconfig` and `dotnet format`; there is no need to argue about style.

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
| A generic repository and a "unit of work" on top of EF Core | `DbContext` in the handler |
| A pass-through `XxxService` that only forwards the call | The handler does the work itself |
| AutoMapper and the like | An explicit projection in `Select` |
| An interface for every class "for tests" | An interface only at a seam |
| A handler calling a handler through the mediator | A shared function in `Domain` |
| An exception as an expected outcome | A value |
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
- **Narrow interfaces and dependence on abstractions** — only at seams.
- Inheritance is not used for code reuse.

## 14. What to check before handing over code

- [ ] The use case is one file in `Features/<Feature>/`; the change did not touch shared files.
- [ ] A query does not write; a command returns what the page needs.
- [ ] Slice types go outside, not entities.
- [ ] Reading is by projection, without `Include` and without queries in a loop.
- [ ] The AI is called outside the transaction; the write is a single transaction together with the `generation` row; a write that bypasses `SaveChangesAsync` runs in a `BeginAsync` transaction.
- [ ] Expected outcomes are values; errors are `ProblemDetails`.
- [ ] No secrets and no home-network addresses.
- [ ] There is a test of the use case; tests run on a copy of the database, not on the working one.
- [ ] Nothing from the anti-pattern table.

## Open

- How the copy of the database for tests is made and how long it takes.
- When the database becomes the reference one — the author will decide when version 1 is released (§67).
- Our own `Result<T>` or a ready-made library.
- Finding the `IEndpoint` implementations: reflection at startup or a code generator.
- Whether architecture tests are needed (forbidding slice-to-slice references), or review is enough.
