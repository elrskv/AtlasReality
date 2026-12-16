# Code design of the service

- **Version:** 0.5
- **Status:** version 0.2 was accepted by the assistant after the blind GPT cross-check (constitution article 18, §88). Version 0.3 (layout by ADR 0008, comments, style) — check under §99: Opus review on 9 December; **GPT has not checked**; Fable checked (TD-12). Version 0.4 — endpoints in `Atlas.Api` by the author's decision (§104; ADR 0008, addendum 2), written by Fable, GPT has not checked. Version 0.5 — documents for the code of B001 1.3 (the submission step in the pipeline, typed message keys, locks that are not a cache, tests with gates); it describes what the code does, no new rules; GPT has not checked (TD-22). In force until the author cancels it. Disagreements of substance go to the author in one line. The author's decisions are marked **[D]** with a reference to the discussion paragraph; the rest are hypotheses
- **Date:** 8 December 2026; versions 0.3 and 0.4 — 9 December 2026; version 0.5 — 11 December 2026
- **Russian version:** [`backend.ru.md`](backend.ru.md)

How the service code is written in .NET. Why it is built this way is in [ADR 0001–0005 and 0008](../adr/README.md). The schema rules are in [`../db-design/standards.en.md`](../db-design/standards.en.md).

The document is written for a developer: common knowledge is not explained; only what was chosen in this project is written down.

## 1. Foundation

Named by the author **[D, §63]**: .NET 11, Feature Slice, MediatR, EF Core, CQRS (command and query), Minimal API with convenient endpoint registration, `IDistributedCache`, SOLID as needed, no anti-patterns. MediatR is version 12.5.0, the last free one **[D, §67]**; in `Directory.Packages.props` it is pinned exactly, `[12.5.0]` ([ADR 0005](../adr/0005-mediator-library-license.en.md)).

Three rules from which the rest follows:

1. **A use case is the unit of code.** A use case is a folder, a type is a file **[D, §97]**, except the use case itself: in `Atlas.Application` the command or query, its validator, handler, response and helper records may lie in one file `Command.cs` or `Query.cs` **[D, §85, §141]**. Every use case of the service is laid out this way (§142, TD-30); a new use case follows the same layout — the assistant's choice (§41), the author may cancel it; ADR 0008, addendum 3. The command or query, the handler and the validator lie in `Atlas.Application`; the endpoint and the request body — in `Atlas.Api`, in the folder with the same path **[D, §104]**. To understand a use case, two folders with one name are enough.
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
  Atlas.Application/            no ASP.NET Core [D, §104]
    Features/
      Questions/
        AskQuestion/            Command.cs — command, validator, handler
        GetQuestion/            Query.cs — query and handler
        QuestionView.cs         shared within the feature
      Stars/  Sky/  Travel/
    Common/                     command and query markers, pipeline, exceptions
  Atlas.Infrastructure/
    Persistence/                two DbContexts, configurations, migrations, the migrate command, dry run
    Readers/                    reading on SQL PostgreSQL behind the Application interfaces
    Ai/                         claude -p and replay
    Network/                    the listen plan: addresses, hosts, own origins; the adapters of the PC, the router of the home network (B002)
    Settings/                   settings: AtlasOptions, SkyOptions, NetworkOptions and their checks
  Atlas.Api/
    Program.cs
    Features/                   the same folders as in Application [D, §104]
      Questions/
        AskQuestion/            Endpoint.cs, Request.cs
        GetQuestion/            Endpoint.cs
      Travel/
        SessionTrailStore.cs    the session trail — shared within the feature, which needs HTTP
    Platform/
      Setup.cs                  service wiring
      Commands/                 reading the command line: the service, migrate, home-network remember (B002)
      Endpoints/                IEndpoint, endpoint registration
      Errors/                   exception handler, error table, ProblemDetails, the shared body writer
      Localization/             response texts per language, Messages.resx (ADR 0009)
      Network/                  Kestrel from the plan, hosts, Origin refusal, docs only on the PC, compression, nosniff
      Sky/                      sky files from src/sky/dist, 503 without a build (B002)
      XmlDocs*.cs               descriptions and examples for Swagger from XML comments
    openapi/
  Atlas.Tests/
```

- References: Domain depends on nothing of ours; Application → Domain; Infrastructure → Application, Domain; Api → Application, Infrastructure. A reference against this order does not build (there are no reference cycles); Api sees Domain through Application; Api does not use it, and review holds that, not the build.
- `Atlas.Api` is the only assembly that knows ASP.NET Core **[D, §104]**. Everything that knows HTTP lives there: endpoints, request bodies and their attributes, `AddValidation()`, ProblemDetails and status codes, the session. Domain, Application and Infrastructure do not reference `Microsoft.AspNetCore.*` — the architecture test checks this (§12).
- The scenario folder in `Atlas.Api/Features` is named and laid out as in `Atlas.Application/Features`; it holds only `Endpoint.cs` and `Request.cs`. An endpoint without a scenario folder in Application is not created — a test checks this.
- Application does not know PostgreSQL SQL or Npgsql: LINQ over `DbSet` goes through `IAtlasDb` and `IAtlasReadDb`; hand-written SQL for reading goes into `Infrastructure/Readers`, SQL for writing and transactions into `Infrastructure/Persistence` (§7).
- A slice does not reference another slice: a scenario file does not name another scenario's folder, and takes from another feature only the types of its folder (a test checks this, §12). Shared code of a feature lies in the feature's folder (`Features/Questions/QuestionView.cs`); code shared by all features goes to `Application/Common`. A reader two slices use (`IKnowledgeReader` — knowledge and the flight) is an interface in Application; its implementation with SQL is in `Infrastructure/Readers`. The trail (`ITrailStore` — the flight and the sky) is a session of ASP.NET Core: its interface, length limit and the pure view of the trail (`TrailView.Of`) are in `Application/Features/Travel`; the implementation is `Atlas.Api/Features/Travel/SessionTrailStore.cs`.
- `public` is the contract between assemblies: an interface that one declares and another implements; exceptions; a scenario's command and query (`Command`, `Query`) and their responses (`QuestionView`, `SkySnapshot`) — `Atlas.Api` sends them; and what the host and tools need: the registration of an assembly (`DataSetup`, `AiSetup`), the EF Core contexts (the `migrate` command and the migration tool take them). The rest is `internal`: handlers, validators, slice services, pipeline steps, and in `Atlas.Api` — the endpoints and request bodies. `InternalsVisibleTo` is only for `Atlas.Tests`: `public` is not added for the tests' sake, and internals are not opened to another working assembly (ADR 0008, addendum 2). Each assembly registers itself: `AddAtlasApplication()` (handlers, validators, slice services), `AddAtlasInfrastructure()` (contexts, readers, AI), `AddAtlasPlatform()` in `Atlas.Api` calls both and adds its own — endpoints, `AddValidation()` (the validation generator sees only the endpoints of its own assembly), errors, the session.
- A read that a command's write depends on goes through the writing entry point (a flight: whether a visit row already exists — under the star lock). The shared readers (`KnowledgeReader`, `NameReconciler`) go through `AtlasReadDbContext` today, which leads to the main database. A write depends on them: `KnowledgeReader` resolves merges and gives the knowledge number the flight locks and writes the visit for, and reconciliation decides whether to make a new knowledge. So before a replica is connected they move to the writing entry point (ADR 0002, Consequences); only the answer's fields may be read from a replica, after the number for the write is settled. The rule: the number used for a write is resolved through the writing path; a view-only read may use the reading path. Today `FlyTo` (a command) and `GetKnowledge` (a query) share one `IKnowledgeReader.ReadAsync`; when a replica is connected, the shared reader is split into these two paths — the writing one for commands, the reading one for queries (ADR 0002). This is the plan for the replica; it is not done today.
- `Application/Common` is not a dumping ground. By the ADRs its own kinds go there even when one feature uses them: shared errors (`Common/Errors`, the submission-number errors included — ADR 0010, and `NothingBehindException`), the AI's input and output (`Common/Ai`: prompts and answer parsing — ADR 0008), markers and steps of the general pipeline (`Common/Pipeline`: `LoggingBehavior`, `ValidationBehavior`, `DryRunBehavior`, `WriteMode`), messages (`Common/Messaging`), database contracts (`Common/Persistence`). A step or marker that serves one feature lives in that feature's folder (`SubmissionBehavior`, `ISubmittedCommand` — §4). Anything else goes to `Common` only when several features use it (`ScenarioName`, for example); what one feature uses lives in its folder. What endpoints share is not here but in `Atlas.Api/Platform/Endpoints` (ADR 0008, addendum 2, item 1): HTTP lives only in Api.
- There are no `Helpers`, `Utils`, `Services`, `Managers` folders.

## 3. A slice

A use case is a folder, a type is a file **[D, §97]**. The folder name is a verb and a noun: `AskQuestion`, `GetKnowledge`, `WriteCard`. In the folder in Application — one file `Command.cs` or `Query.cs` **[D, §141]**: the command or query, the validator (if the command has input rules, §6), the handler and a response, if it is needed only by this use case (section 11). The exception is a response named in the API contract: it lies in the feature folder (`QuestionSummary`, `SkySnapshot`, `ConstellationInfo`), because the namespace of a use case folder would add the folder name to the OpenAPI schema name (`GetSkySkySnapshot`), and that changes the contract. In the folder with the same path in Api **[D, §104]** — `Endpoint.cs` and `Request.cs` (if the endpoint has a body).

A sketch of a query:

```csharp
// Atlas.Application/Features/Questions/GetQuestion/Query.cs
namespace Atlas.Application.Features.Questions.GetQuestion;

/// <summary>An asked question with its answer, route and next questions.</summary>
/// <param name="Id">The question id.</param>
public sealed record Query(int Id) : IQuery<QuestionView>;

// The same file: the handler of the query.
/// <summary>Reads the question from the read context; a missing one is 404 not-found.</summary>
internal sealed class Handler(IAtlasReadDb db) : IQueryHandler<Query, QuestionView>
{
    public async Task<QuestionView> Handle(Query query, CancellationToken ct)
    {
        var question = await db.Questions
            .Where(q => q.Id == query.Id && q.AskedAt != null)
            .Select(q => new { q.Id, q.Body, q.Answer, AskedAt = q.AskedAt!.Value })
            .SingleOrDefaultAsync(ct);
        if (question is null)
        {
            throw new NotFoundException(MessageKey.QuestionMissing.With(query.Id));
        }

        // ... the route and the next questions, each a projection
    }
}

// Atlas.Api/Features/Questions/GetQuestion/Endpoint.cs
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.GetQuestion;

namespace Atlas.Api.Features.Questions.GetQuestion;

/// <summary>Address <c>GET /api/questions/{id}</c>: an asked question read back.</summary>
internal sealed class Endpoint : IEndpoint
{
    public static void Map(IEndpointRouteBuilder app)
    {
        app
            .MapGet("/api/questions/{id:int}", GetAsync)
            .WithName(nameof(GetQuestion))
            .ProducesProblems(StatusCodes.Status404NotFound);
    }

    /// <summary>Returns an asked question with its answer, route and next questions.</summary>
    /// <param name="id">The question id.</param>
    /// <response code="200">The question with its answer, route and next questions.</response>
    /// <response code="404">There is no such asked question.</response>
    private static async Task<Ok<QuestionView>> GetAsync(int id, ISender sender, CancellationToken ct) =>
        TypedResults.Ok(await sender.Send(new Query(id), ct));
}
```

- The request and response types belong to the slice or the feature. Entities are not exposed outside.
- The command and the query are `public sealed record`: this is the contract that `Atlas.Api` sends (§2). The handler and the validator are `internal sealed`. Dependencies come through the primary constructor, as interfaces.
- The endpoint and the request body are `internal sealed` in `Atlas.Api`. The operation name is `nameof(<scenario folder>)`: `operationId` and the schema name are built from it and from the folder name (§11), so the folders in the two assemblies are named the same.
- A number shared by the check and the OpenAPI description (the question length limit) is a setting (`QuestionOptions`, §10), not a constant on the command: the validator and the schema transformer read one value (B001 1.2, §105).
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
| Way into the database | `IAtlasDb` (a shared reader — `IAtlasReadDb`, see §2; the number used for a write — through the writing path, with a replica the shared reader is split, §2) | `IAtlasReadDb`; except `GetQuestionBySubmission`: it and the repeat check read the primary database through `ISubmissionReader`, also after a replica is connected (ADR 0010, addendum 2, item 5) — otherwise an answer just committed could come back as 404 |
| Writes | yes | **never** (what the test holds and what review holds — below) |
| Transaction | one per command that writes to the database, around the write only; a command that changes only session state (`GoBack` — the trail in the ASP.NET Core session, `ITrailStore`) opens no transaction | none |
| Dry run | rollback of the database transaction; the trail in the session is not rolled back (ADR 0002) | does not apply |
| Returns | what the page will show right after the write | the whole response, as a projection |

- The markers are thin wrappers over MediatR 12.5.0: by the marker the pipeline tells a command from a query, and the dry run depends on that (ADR 0002). The database entrance is a convention: a command handler takes `IAtlasDb`, a query handler `IAtlasReadDb` or a reader; the types do not check it, review does. Of "a query never writes" the architecture test (§12) holds only one thing: a query handler's constructor graph does not reach `IAtlasDb` or `IWriteTransactions`. The read of the primary database through `ISubmissionReader` is a read-only contract, and review holds that its implementation never writes; the rest is review too. The dry run (`DryRunBehavior`) does not cover queries: a write made by a query would not be rolled back. This is also said in the comment to them in the code (TD-07).
- The handlers and messages of slices depend only on these marker interfaces, not on the library directly. The library is visible in `Application/Common`, in `ApplicationSetup`, in pipeline behaviors (`IPipelineBehavior`) wherever a behavior lives, such as `Features/Questions/Submissions/SubmissionBehavior`, and in one endpoint parameter, `ISender`: replacing the library touches one line per endpoint, and no wrapper of our own is made for that.
- A handler does not call another handler through the mediator. Logic shared by two use cases is a rule in `Domain` or a service behind an interface.
- **A background entry point sends commands as an endpoint does** (ADR 0011). A hosted background service (a `BackgroundService` in `Atlas.Api/Platform/Background`) is an entry point like an endpoint: it holds no logic, it takes a knowledge from the queue and sends a command through `ISender` in a scope of its own (`IServiceScopeFactory`), and the work lives in an ordinary use-case folder `Atlas.Application/Features/<Feature>/<UseCase>` without an endpoint (`VerifyCard`, `RescanCards`) — with the same logging, pipeline and rules. The memory of the service (the queue, the states) is visible to the service only through a narrow public consumer contract (`IVerificationConsumer`); no `InternalsVisibleTo` is added for the background. The `catch` of the service loop is the one error handler of the background, the same meaning as the exception handler of a request: the error goes to the log whole and the loop goes on; a stop (`OperationCanceledException` by the token of the host) leaves the loop. The clock is `TimeProvider`. There is no service where the service cannot write (`Atlas:ForceDry`), in the `migrate` mode and when the OpenAPI description is built. A test that writes a card on a factory with the background waits for the end of the check before the rows are cleared (§12).
- The pipeline behaviors are registered in `ApplicationSetup` in order, outermost first: logging (`LoggingBehavior`) → submission (`SubmissionBehavior`) → input validation (`ValidationBehavior`) → the dry run (`DryRunBehavior`) → the handler. Logging is outside so that it times the whole request, a refused input included; validation comes after submission so that a written retry is answered without checking the text again (the length limit may have been lowered); the dry run is innermost so that the rollback covers exactly what the command wrote. `PipelineTests` holds the order. A behavior needed by one slice lives in the slice: the submission step is in `Atlas.Application/Features/Questions/Submissions/` (B001 1.3, clarification 17; ADR 0010).
- **The submission step** is one open behavior `SubmissionBehavior<TRequest, TResponse>` with a type check: a request that does not implement `ISubmittedCommand` goes straight on. One open behavior with a type check, not two closed ones: the order of closed and open registrations in the container is not guaranteed. For an `ISubmittedCommand` (both question commands, `AskQuestion` and `AskNextQuestion`) it sets the overall deadline of 190 seconds from receipt of the request (a `CancellationTokenSource` on `TimeProvider`, linked to the token of the application stopping); the deadline cancels work only before COMMIT starts (next item). With a submission number (`SubmissionId`) it reads the written question through `ISubmissionReader` from the main database, takes the `ISubmissionLock` — the number goes into the state "checking" —, reads the database again, moves the number to "executing" with its fingerprint and runs the rest of the pipeline under the lock. A repeat that meets "checking" waits for `SubmissionHold.Settled` (at most 5 seconds per request, `SubmissionWait`) and decides again; if it does not settle in time — 409. 409 `question-in-progress` and 422 `submission-mismatch` by fingerprint are given only in "executing": so a request with another text that took the freed lock does not hide the question just written (`SubmissionRaceTests`). When the deadline runs out before COMMIT starts — `AiTimeoutException` and a rollback; a cancellation by the application stopping goes on as it is. A lost commit confirmation (`CommitOutcomeUnknownException`) and a unique index collision (`UniqueConflictException`) are handled by the same step. After a lost acknowledgement the number stays "executing" until the outcome is settled (ADR 0010, addendum 3, item 1, refinement): once a second the question is first read by its submission number — a visible row is answered as for a repeat, whatever `pg_xact_status` says; with no row, `pg_xact_status` of the transaction id the exception carries decides: `in progress` and `committed` — wait and read again; `aborted` — the number is let go and the request fails as `unexpected`; an empty status — not stored; an empty transaction id (`WriteTransaction` never gives one; from another implementation it means COMMIT was never sent) — not stored. Any failure of these reads, a database fault or any other, is retried once a second; only the application stopping ends the wait. Meanwhile a repeat is decided like any other: the database first — once the row is visible, it decides (the fingerprint matches — 200, it does not — 422), even while the original request is still settling; until then the "executing" entry in the lock decides: the same fingerprint — 409, another — 422; the AI is not called (ADR 0010, addendum 3, item 1, refinement of 15.12.2026). When the first read of a repeat fails (not by the request's own cancellation), the lock decides without reading the database (B001 1.4, clarification 31; `SubmissionHoldVerdict`): "executing" gives 409 or 422 by the fingerprint; "checking" is waited for within the same 5 seconds and looked at again; no entry, or an entry freed meanwhile, gives the original failure. The number is not taken meanwhile: `Peek`, not `TryEnter`. The question text for the AI and the store is `SubmissionText.Canonical`, the same form as the fingerprint's (B001 1.4, clarification 30); the length is checked on the text of the request, with no cutting: after NFC the stored text is now and then a few characters over the limit. The method grows: its length is watched under TD-11, split into steps at once.
- A question command handler writes in this order: the new-name locks → `SaveChangesAsync(ct)` → `CommitAsync(ct)`: the deadline cancels what has not begun and never breaks a commit that has — `CommitAsync` is cancelled by the token up to COMMIT and sends COMMIT itself without it (the rule for every writing command, below). This is one of the two named exceptions to §7's rule "the token reaches every database call" (the other is the rollback of a dry run, §7); 504 `ai-timeout` means the deadline ran out before COMMIT started. `WriteTransaction.CommitAsync(ct)` reads the transaction id before COMMIT (`pg_current_xact_id()`, with the token; a failure of that read is an ordinary error), checks the token (run out — a cancellation, COMMIT not sent) and sends COMMIT with `CancellationToken.None`; any exception of COMMIT it wraps in `CommitOutcomeUnknownException` with that id.
- Input validation — FluentValidation **[D, §101]**: the class `Validator` in the file of the use case (`Command.cs`), the rules of the command without the database and external systems; a rejection is `InvalidInputException`. Minimal API attributes stay at the boundary, in `Atlas.Api` — they set the shape of the request and, for request parameters, the OpenAPI schema constraints (`minimum`, `maximum`); for a body property, `[StringLength]` on a positional record parameter still checks the length, but `maxLength` does not reach the schema (ADR 0008, addenda 1 and 2).
- Mediator notifications (`INotification`) are not used until there is an event that two parties subscribe to.

## 5. Endpoints

Endpoints live in `Atlas.Api/Features/<Feature>/<Scenario>/Endpoint.cs` **[D, §104]**; `IEndpoint` and the registration — in `Atlas.Api/Platform/Endpoints`.

```csharp
internal interface IEndpoint
{
    static abstract void Map(IEndpointRouteBuilder app);
}
```

- `Program.cs` wires up all endpoints in one line: `app.MapEndpoints()` finds the `IEndpoint` implementations in the assembly `Atlas.Api`. A new slice does not register its endpoint by hand and does not edit shared files beyond what it needs **[D, §63: convenient registration]**. The needed additions are allowed: resource entries and message keys, the `ProblemTable` row of a new error, contract types (a `ProblemCode` value and its exception in `Application/Common/Errors`), the regenerated `openapi/v1.json`.
- An endpoint is thin: accept the input, send it to the mediator, translate the response into HTTP. There is no logic in it. The other way round is the same: Application does not know HTTP — neither `HttpContext`, nor status codes, nor the session.
- **An endpoint that takes `dry`** calls `WriteMode.RequestAsync(dry, IDatabaseCopy, …)` (`Atlas.Api/Platform/Endpoints`) as its first line: `dry=true` on a database without the copy mark is a 403 `dry-run-forbidden`, before the submission number is parsed and before the pipeline (B001 1.4, clarification 29); binding and the body's attribute checks (`[Required]`) come earlier: they are reading the request, a 400. These are all the question, flight, step-back and card endpoints.
- All endpoints are under `/api`. Plural nouns, the id in the path: `/api/questions/{id}`, `/api/knowledge/{id}/card`.
- JSON is in `camelCase`. Return types are `TypedResults` and `Results<…>`: the OpenAPI description is built from them.
- An error is `ProblemDetails` (RFC 9457), one format for the whole service. API documentation is kept through Swagger **[D, §102]**: the Swagger UI page over the same `/openapi/v1.json` (B001, version 1.1, clarification 1); each endpoint has a description, parameters, response codes and examples. The page is `/swagger`, package `Swashbuckle.AspNetCore.SwaggerUI` `[11.0.1]` (MIT; the interface only, the Swashbuckle generator is not installed), open in every environment (TD-06). The assistant's choice: an operation transformer `XmlDocsOperationTransformer` in `Atlas.Api/Platform` carries the texts from the XML comments into the description; it reads the `.xml` files next to the assemblies: the comments of the endpoints and request bodies — from `Atlas.Api.xml`, the responses — from `Atlas.Application.xml` (set up in TD-06, when the endpoints lay in Application and Microsoft's generator did not see them; after §104 it stays — one source of texts and examples). `.WithSummary` and `[Description]` are not used: the text lives in one place, the comment. B001 criterion 8a is checked by `DocumentationTests`.

## 6. Errors and input validation

- **An error is an exception [D, §97].** "Not found", "invalid input", "nothing behind" and AI errors are exceptions from `Application/Common/Errors`, one per `ProblemCode` (ADR 0008). The handler returns a response, not a `Result<T>`. The exception carries the error code, not the HTTP status.
- **Which HTTP form an error takes is decided by one folder**, `Atlas.Api/Platform/Errors` (ADR 0008, addendum 2): the table "code → `status`, `type`, `title` key" (`ProblemTable`), the body writer (`IProblemWriter`), the exception handler (`IExceptionHandler`) and the ProblemDetails setup for the framework's own responses. An unknown exception becomes 500 `unexpected`, goes to the log in full, and outward without details. A `catch (Exception)` that swallows the error is forbidden. One named exception is waiting for the outcome of a lost commit (§4): every failure of the read is logged and retried once a second until the outcome is known; the application stopping goes on as it is. A `catch (Exception)` that rethrows what it cannot explain does not swallow the error: the failed first read of a repeat (the lock decides, §4) and `ForceDryCheck` (a failed read of the mark at start, §10).
- **The error body has four fields:** `type`, `title`, `status`, `detail` (B001, clarification 4). There are two exceptions, both bypassing the shared error-body writer: the refusal of the host filter — `400` with no body (B001 1.3, criterion 15ж and clarification 18; `HostFilterSetup`, `IncludeFailureMessage = false`); a sky that is not built — `503` `text/plain; charset=utf-8` for `/` and `/index.html` from `SkyMissingStep`, the text is the resource `sky-missing.text` (B002, clarification 3; ADR 0009). The `errors` and `traceId` that the framework adds are removed; the trace number stays in the log.
- An outcome that is not an error (the first entry into a star or not) is a value in the response.
- AI errors (B001, clarification 5): unavailable — 502 `ai-unavailable`, answered in the wrong shape — 502 `ai-bad-answer`, no answer within 180 seconds — 504 `ai-timeout`; anything else unexpected — 500 `unexpected`. The overall deadline of a question is 190 seconds counted from receipt of the request (the AI, the reconciliation and the write are inside it); "receipt" is the request entering the submission behavior `SubmissionBehavior`, where the timer is set (the same in ADR 0010, addendum 2, item 4); before it comes everything ahead of the submission step: middleware, reading and binding the body, the endpoint's shape checks, the logging step. Kestrel bounds the body read only weakly (by default 240 bytes a second after 5 seconds; no body-size limit is set), and the margin between the sky's deadline (200 seconds) and the service's (190) is 10 seconds; a slow body beyond the margin is TD-44; when it runs out before COMMIT starts — a rollback and the same 504 `ai-timeout` with one shared `detail`. It never breaks a commit that has begun (§4).
- Submission codes (B001 1.3): `question-in-progress` — 409 (the same submission number is being written now), `submission-mismatch` — 422 (the number is taken by another command). The framework's own responses go by status (`ProblemTable.OfFrameworkStatus`): 400 — `invalid-input`, 404 — `not-found`, 405 — `method-not-allowed`, 415 — `unsupported-media-type`, any other — `http-<status>` with one pair of keys, `http-error.title` and `http-error.detail` (the status is an argument).
- Input is checked in three layers, each with its own job. Shape (required, length, range) — attributes on `Request` and the endpoint parameters in `Atlas.Api`, the built-in Minimal API validation; they also give the OpenAPI schema constraints for the parameters (on a body property, `[StringLength]` on a positional record parameter does not reach the schema: ADR 0008, addendum 1). A length that comes from a setting is checked by the validator, not by an attribute: an attribute cannot read settings, and a number in code would drift from the setting (B001 1.2, §105); a schema transformer writes the same value into the OpenAPI schema. Rules of the command that need no database (the length from the setting, the question is not empty after cleaning, the number is in range) — `Validator` on FluentValidation in the file of the use case **[D, §101]**; a validator sees only what the attributes let through. Rules that need the database (no such knowledge, nothing behind) — in the handler. A string whose length the validator checks gets `[Required(AllowEmptyStrings = true)]` on the `Request`: otherwise the attribute refuses blank text before the length is checked. A body that cannot be read is 400 `invalid-input` too, in every environment.
- **Texts for a person live in resources, not in code [D, §114; ADR 0009].** The `title` and `detail` of a response and the other messages of the service are in `Atlas.Api/Platform/Localization/Messages.resx` (Russian is the default language), read through `IStringLocalizer<Messages>`; a Cyrillic string literal in code fails the test `MessageResourcesTests`. A new text is an entry in the `.resx` and a key.
- **Typed keys (ADR 0009; B001 1.3).** A message is built only from a key: `MessageKey0` (a text with no placeholders), `MessageKey1<T0>`, `MessageKey2<T0, T1>` — by the number of placeholders `{0}`, `{1}`; the method `With(…)` returns a `Message` — the key and its arguments. A `Message` has no text; the language is chosen where it is known. The keys of Application and Infrastructure are static fields of `MessageKey` (`Application/Common/Errors`), the keys of `Atlas.Api` itself are `MessageKeys`. `AtlasException(ProblemCode, Message)` carries the `Message`; `Exception.Message` is the key and arguments in English, for the log. A validator names its message like this: `.WithMessageKey(MessageKey.QuestionTooLong.With(max))` (`MessageRules`); `ValidationBehavior` carries it into `InvalidInputException`.
- **The writer takes keys only.** `IProblemWriter.WriteAsync(context, ProblemInfo, Message detail, exception, ct)` accepts no strings and fetches the texts from the resources itself; `ProblemInfo` is `Status`, `Type`, `TitleKey`, with no text. The exception handler, the status-code pages and the ProblemDetails setup for attribute-validation responses all end in it. There are no `title` or `detail` literals in `Platform/Errors`. `MessageResourcesTests` holds: every key has an entry in the resources, an entry has exactly the placeholders `{0}…{n-1}` of its key type, no entry is without a key, every code of `ProblemTable.All` has a `title`.
- Text from a human is brought to one form once, on input: for a question that is the canonical form of the fingerprint (`SubmissionText.Canonical`: a lone surrogate and U+FFFE become U+FFFD, Cf removed, NFC, whitespace and control characters become a space, runs of spaces collapsed, ends trimmed), and exactly that form goes to the AI and is stored (B001 1.4, clarification 30). The order of B001 (clarification 9a): the length of the raw string is checked first, longer than the limit is `400 invalid-input` with no truncation; emptiness is judged on the canonical form.

## 7. EF Core

The schema rules are in the database standard. Here — only code.

- The handler works with `DbSet` through `IAtlasDb` or `IAtlasReadDb` — the context interfaces from Application (ADR 0008). There is no generic repository and no "unit of work" of our own ([ADR 0003](../adr/0003-data-access-ef-core.en.md)).
- Reading is a `Select` projection straight into the response. `Include` is not used in read queries.
- The reading context is without tracking as a whole (`UseQueryTrackingBehavior(NoTracking)`); `SaveChanges` is forbidden in it.
- Entity configuration is in `IEntityTypeConfiguration<T>`, one file per entity. There are no data annotation attributes on entities.
- Codes are stored as snake_case text: an `enum` in C#, `HasConversion<SnakeCaseEnumConverter<TEnum>>` and a `check` constraint built from the same codes (`CheckSql`). A bare `HasConversion<string>` writes the member name (`AiCreated`), and the constraint rejects it.
- Hand-written SQL for reading is `FromSql` or `SqlQuery<T>` with interpolation (it yields parameters), in `Infrastructure/Readers`. SQL for writing and transaction control (an insert with `ON CONFLICT`, `pg_advisory_xact_lock` locks, `pg_current_xact_id()`) is in `Infrastructure/Persistence`: `ExecuteSqlAsync` or `SqlQuery<T>` with interpolation; `ExecuteSqlRawAsync` only with parameter places `{0}`, `{1}`… built from indices and the values in a separate array. Concatenating values into SQL text is forbidden everywhere; so is `FromSqlRaw` with string concatenation.
- No lazy loading. A query in a loop over items is an error. One named exception is waiting for the outcome of a lost commit (§4, `SubmissionBehavior.SettleAsync`): ask the database once a second until the outcome is known.
- `async` only; the `CancellationToken` reaches every database call. Two named exceptions, both with `CancellationToken.None`: COMMIT itself (inside `WriteTransaction.CommitAsync`, for every writing command) — neither the overall deadline nor a cancelled request breaks a commit that has begun (§4); and the mandatory rollback of a dry run — `DryRunBehavior` calls `IDryRunScope.RollBackAsync(CancellationToken.None)` in `finally`, and `DryRunInterceptor` passes that token to the rollback of the transaction: the cleanup never depends on a request already cancelled. It is not guarded against a failure of the rollback itself (a lost connection): that exception replaces the handler's.
- A writing command takes a transaction from `IWriteTransactions.BeginAsync()` (ADR 0008) at the end of the handler (for a question command, after the AI has answered): an `await using` transaction, `LockAsync(kind, number)` for a lock if one is needed, one `SaveChangesAsync(ct)` or the write SQL, `CommitAsync(ct)` at the end. Commands do not use the implicit transaction of `SaveChangesAsync` without `IWriteTransactions`: it sends COMMIT with the request's token, and §4's rule "a commit that has begun is never broken" does not hold on it. The pipeline does not open a transaction around the whole handler — it would be held while the AI answers (section 8). The dry run is a pipeline behavior that gives the handler a write that rolls back instead of committing. In a dry run `CommitAsync` does nothing — the pipeline step rolls back; a transaction closed without `CommitAsync` (including because of an exception) is rolled back.

## 8. The AI call

The seam: the `IAiGateway` interface, behind it — the `claude -p` command (the author's decision on generation under the subscription) and the `replay` mode with responses from files.

- **The AI is called outside the database transaction.** First the AI's response (7–8 seconds), then one short write transaction. A use case is one AI call and one transaction (a conclusion of probe 017).
- **The AI's answer is not tied to the connection [D, §60].** A command that calls the AI runs not under the request's cancellation token but under the application-stopping token: the phone has disconnected — the answer is still completed and written.
- An AI call is written to `atlas.generation` (model, prompt version, time, raw response) in the same transaction as its result. A timeout, an unavailable AI and an answer of the wrong shape are not written to the database (B001, clarification 5) — only to the service log; a dry run rolls the `generation` row back with everything else.
- **The row of the attempt of a check is written before the AI is called** (ADR 0011, point 3) — the one exception to the rule "the call and its result in one transaction". The daily cap of the checks is counted by the rows of `atlas.generation` (`purpose = verify`), so the row of an attempt is a short write of its own under the gate of the budget (`IVerificationBudget.AttemptAsync`: the check of the cap and the write of the row are one step), made before the AI: a stop, a broken connection and a failure do not lose the count. The start of the row and the bounds of the day of the cap come from one reading of `TimeProvider` inside the gate. The answer is written later, in a short transaction of its own, into the same row (`model`, `duration_ms`, `raw_output`) together with the result; a failed attempt stays a row without an answer, and the count of the day stays right. The other calls (`route`, `card`, "more") write their row together with the result, as before.
- The AI prompt texts are in `Ai/`, with a version number. The model is set explicitly.
- The AI's response is untrusted input: it is parsed strictly; a wrong shape is a clear error, not a crash.

## 9. Cache

- Only through `IDistributedCache` **[D, §52, §63]** ([ADR 0004](../adr/0004-distributed-cache.en.md)).
- Keys are built in one place (`Infrastructure/Cache/CacheKeys`), with a prefix and a version: `atlas:v1:<what>:<whose>` — when the code writes to the cache itself. The trail lives in the ASP.NET Core session (`Atlas.Api`, `SessionTrailStore`), and the session stores itself in `IDistributedCache` under its own keys; the key inside the session is `trail`.
- Every entry has a lifetime. The cache can be lost at any second without harm to the data.
- Query responses are not cached in advance: measure first.
- **The submission lock and the session queue are not a cache** (ADR 0010, addendum 1, point 6). `SubmissionLock` (`Atlas.Application`, a singleton, a `ConcurrentDictionary`) holds the numbers that requests of this process are handling now and nothing longer than a request; the truth about a submission is in the database (`atlas.question.submission_id`), and under ADR 0004 a cache is never a source of truth. The states of a number: taking it puts it in "checking"; after the database is read again, "executing" with the fingerprint. A repeat that meets "checking" waits for `SubmissionHold.Settled` (up to 5 seconds) and decides again; 409 or 422 by fingerprint only in "executing" (§4). The lock waits for nothing itself: whoever must wait takes `SubmissionHold.Settled`. The session queue is `SessionTrailLock` over the singleton `KeyedLocks` (`Atlas.Api/Features/Travel`, a `SemaphoreSlim` per key with a reference count; the entry goes with the last holder); the key is the value of the session cookie, not `Session.Id` (reading it loads the session before the lock). Both locks live in the memory of the process, so their guarantee holds **for one instance of the service**: a second instance starts only together with a shared lock (ADR 0010, "When to revisit"; the debt register). Neither goes through `IDistributedCache` or gets a key in `CacheKeys`.
- **`CardBoard` is not a cache** (ADR 0011, point 2; plan B003). The board of the cards (`Atlas.Application/Features/Cards/Board`, a singleton behind the narrow interfaces `ICardLock`, `ICheckBoard`, `IVerificationConsumer`) holds the lock of the cards by knowledge number, the states of the checks, the queue of the second pass and the places taken in the daily cap — only what is happening in the process now. The truth is in the database (`description`, `claim`, the rows of `generation`), and a value that can be read from there is not kept on the board (the usual time of writing a card is computed by a query on every read). At the start the queue is built from the database (`RescanCards`). The gate of the cap (`ICheckBoard.Gate`) makes the count of attempts in the database and the places in memory one operation. Like the locks above, the board lives in the memory of the process, and its guarantee holds **for one instance of the service** (TD-29). It does not go through `IDistributedCache` and gets no key in `CacheKeys`.

## 10. Settings and secrets

- Settings are typed (`IOptions<T>`) and validated at startup: a service with an invalid setting does not start.
- The repository is public: it contains no passwords, keys or home-network addresses. The database password is read from a file outside git, as now; the licence key — from an environment variable or the developer's secret store.
- A service that must not write (`ForceDry`) does not write to the database, whatever the caller asks for (a finding of probe 017, §55). A dry run does not roll back session state: the trail (`ITrailStore`) is moved by a flight and by `GoBack` in a dry run too (ADR 0002). The guarantee rests on the rollback transaction: it opens on the first `SaveChangesAsync` or in `IWriteTransactions.BeginAsync()`. So any write that bypasses `SaveChangesAsync` (`ExecuteUpdateAsync`, `ExecuteDeleteAsync`, SQL), even a single statement, runs only inside a transaction from `IWriteTransactions.BeginAsync()`. Identity numbers handed out in a rolled-back transaction are not given back — which is why a dry run does not go to the working database either (article 25).
- **A dry run happens only on a copy of the database** (B001 1.4, clarifications 27, 28; article 25). A copy is a database carrying the `New-Copy.ps1` comment (`CopyMark`, exact comparison). `ForceDry` on a database without the mark, or with an unreadable mark, stops the service from starting: `ForceDryCheck` (an `IHostedLifecycleService` in `Atlas.Api/Platform/DryRun`) checks before Kestrel. `IDatabaseCopy` (`Atlas.Infrastructure/Persistence`) reads the mark and remembers it until restart; a failed read is not remembered, so the next request reads again.

## 11. Small things we agree on once

- **One type per file [D, §85, §97].** One exception — a use case in `Atlas.Application` **[D, §85, §141]**: the command or query, validator, handler, response and helper records may lie in one file `Command.cs` or `Query.cs` (the architecture test recognises a use case folder by these names). Everything else is one type per file; the endpoint and the request body stay in `Atlas.Api`. In tests, next to a test, its stand-in types may lie.
- The namespace follows the folder and is file-scoped; `sealed` and `internal` by default (the contract between assemblies is `public`, §2), `record` for messages.
- Scenario types are named the same way in every folder (`Command`, `Handler`, `Request`), so the log and diagnostics write the scenario name from the namespace, and the OpenAPI schema name is the scenario folder name plus the type name (`AskQuestionRequest`). A scenario is the fifth segment of a namespace `Atlas.<Assembly>.Features.<Feature>.<Scenario>`, the same in Application and in Api (`ScenarioName`).
- `Nullable` is enabled, warnings are errors.
- Time goes through `TimeProvider`, not `DateTime.Now`. A point in time written to the database is set by the database itself. The exception is a moment the answer returns right after the write (`atlas.question.asked_at`): it is set through `TimeProvider` to the microsecond, as PostgreSQL stores it, so the answer matches what was written without reading it again.
- The log is structured: a template and parameters, no string interpolation.
- Formatting is `.editorconfig` and `dotnet format`; the rules below are checked by the build where possible.

## 11a. Comments [D, §96]

- An XML description (`/// <summary>`) — for every public type and member and every handler and endpoint: what it does, which use case or spec item it serves. It also goes into the OpenAPI description. An endpoint method also has `<param>` for each path and query parameter, `<response code="…">` for each response code, and the request-body and 200-response types have an `<example>` with JSON (atlas content in an example is in Russian); the Swagger documentation is built from them (§102, §5). The example of a list is the example of its item. The compiler warning CS1591 (no description on a public member) is a build error from the comments commit (TD-05) on, except migrations. It sees only `public`: commands and queries now fall under it; handlers, validators, endpoints and request bodies are `internal`, and their descriptions are checked by review, and for endpoints and bodies also by `DocumentationTests`. The comments of the endpoint and of `Request` lie in `Atlas.Api` — next to the code they describe.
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
- Every test sees the database as it was before it. A test talks to the service over HTTP and they share no transaction, so changes are not rolled back but removed: tests run one at a time, before a test the largest row number of every `atlas` table is remembered, afterwards every newer row is deleted (`RowWatermark`, plan B001). The limit of this cleanup: it only deletes rows added during the test; it does not restore changed or deleted rows and does not reset identity sequences. A test that must change existing rows or rely on sequence values takes its own copy of the database or restores it itself. Rows that were in the copy are never changed by tests: a scenario that changes a row (a next question fills in a suggested one) creates that row itself first. A test waits for the answer to each of its commands before the cleanup — a command with the AI finishes writing even after the client leaves. If an answer was not waited for (a timeout, a cancellation), the run on that copy counts as dirty: the final run goes only on a copy recreated by `New-Copy.ps1`. Two runs never share a copy: a run holds the lock `pg_try_advisory_lock(2, 0)`. The copy is made from the reference `atlas_seed` (`src/tools/New-Copy.ps1`).
- **Races are checked with gates, not with pauses [B001 1.3, plan].** A race test raises `GatedFactory` (`Atlas.Tests/Infrastructure/Gates`): the AI answers from the test's script (`ScriptedAi`), the reads of the submission numbers, the lock and the write transactions are wrapped (`ReaderSpy`, `LockSpy`, `TransactionsSpy`) in `ConfigureTestServices`, and a `Gate` stops a request at the chosen point until the test opens it. The clock of the deadline is the test's `ManualTimeProvider` (the package with a fake clock is not added): the test moves time by hand, so the 190-second deadline waits for a call of `Advance`, not for seconds. There are no "for the test" places in product code: everything is outside, through `ConfigureTestServices`. Races are not reproduced by hand — the tests close them (`SubmissionRaceTests`, `NewNameRaceTests`, `VisitRaceTests`, `TrailRaceTests`).
- A test of behaviour that changes is written first and fails first. A pure function with no database is a unit test: the order of the name-lock keys (`NameLockKeys`), the submission fingerprint (`SubmissionFingerprint`), the check of the copy mark (`WorkingDatabaseGuard.CheckMark`: the name exactly `atlas_test`, no `Trim`, no case folding).
- After checking the name and the copy mark, `TestDatabase` itself applies the missing migrations to `atlas_test` and prints their list: the copy is shared by the working trees, refresh it with `New-Copy.ps1 -Force`.
- A unit test is for pure logic with many cases: name reconciliation, normalisation, parsing the AI's response.
- There are no fakes (`mock`) for `DbContext`.
- Tests stand in for a database without the copy mark by substituting `ICopyMarkSource` (`CopyMarkFactories`), not with a real database; `CopyMarkTests` ties the three texts of the mark together (`New-Copy.ps1`, `CopyMark`, `WorkingDatabaseGuard`).
- A test is named after the behaviour: `Asking_a_question_stores_the_route`.
- A spec acceptance criterion that can be checked automatically gets a test.
- **Architecture tests** (`Atlas.Tests/Platform/ArchitectureTests.cs`; ADR 0008, addendum 2) hold what the assembly references do not: Domain, Application and Infrastructure do not reference `Microsoft.AspNetCore.*`; a query handler's constructor graph does not reach `IAtlasDb` or `IWriteTransactions` (§4; of "a query never writes" the test holds nothing more); a scenario file does not name another scenario's folder by its full name (§2; through the shared namespace of a feature the test does not see the dependency — review holds that); each endpoint in Api has a use case in Application with the same namespace (the folder path equals the namespace by the rule of section 11, review holds it). No library is installed for this: reflection and reading of sources, as in `StyleTests`.

## 13. Anti-patterns

Excluded **[D, §63]**. The list is the assistant's proposal.

| We do not do | Instead |
|---|---|
| A generic repository and a "unit of work" on top of EF Core | `IAtlasDb` or `IAtlasReadDb` in the handler — the `DbContext` behind an interface (§7) |
| A pass-through `XxxService` that only forwards the call | The handler does the work itself |
| AutoMapper and the like | An explicit projection in `Select` |
| An interface for a record, a response or a pure utility | An interface on a service — on the thing that does the work and has dependencies [D, §97] |
| A handler calling a handler through the mediator | A shared function in `Domain` |
| `Result<T>` and a manual `IsOk` check | An exception from `Common/Errors` and one handler [D, §97] |
| `catch (Exception)` without rethrowing | One handler per application; the exception is the logged wait for a commit's outcome (§4, §7). A `catch` that rethrows does not break the rule: the failed first read of a repeat (§4), `ForceDryCheck` (§10) |
| `.Result`, `.Wait()`, `async void` | `await` all the way to the top |
| `IServiceProvider` in a handler, static mutable state | Dependencies through the constructor |
| An entity in an endpoint's response | The slice's response type |
| `Include` and a query in a loop when reading | A projection, one query |
| Logic in `Program.cs` or in an endpoint | A handler |
| `HttpContext`, status code, session, binding attribute in Application or Infrastructure | An interface in Application, the implementation in `Atlas.Api` [D, §104] |
| An endpoint in `Atlas.Api` without a scenario folder in Application, or with another folder name | The same `Features/<Feature>/<Scenario>` in both assemblies [D, §104] |
| A setting, flag or extension point "for the future" | Add it when it is needed |
| Building SQL by concatenating strings | Parameters |

SOLID as needed **[D, §63]** — as the assistant reads it:

- **One reason to change** — a slice has exactly one by construction.
- **Open for extension** — new behaviour arrives as a new slice or a pipeline behavior, not by editing someone else's code.
- **Narrow interfaces and dependence on abstractions** — at each of our own services [D, §97]; an interface is narrow by what the slices need.
- Inheritance is not used for code reuse.

## 14. What to check before handing over code

- [ ] The use case is a folder in `Features/<Feature>/`, one type per file (or an Application use case in one file `Command.cs`/`Query.cs`, §141); the endpoint and the request body are in the folder with the same path in `Atlas.Api`; the endpoint is not registered by hand, and shared files are touched only by the needed additions (resources and message keys, the `ProblemTable` row, the `ProblemCode` value and exception of a new error, the regenerated `openapi/v1.json`); assembly references are not broken, and Application has nothing from HTTP.
- [ ] A query does not write; a command returns what the page needs.
- [ ] Slice types go outside, not entities.
- [ ] Reading is by projection, without `Include` and without queries in a loop (except the wait for a commit's outcome, §4).
- [ ] A writing command commits through `IWriteTransactions` and `CommitAsync(ct)`, without the implicit transaction of `SaveChangesAsync`.
- [ ] The AI is called outside the transaction; the write is a single transaction together with the `generation` row; a write that bypasses `SaveChangesAsync` runs in a `IWriteTransactions.BeginAsync()` transaction.
- [ ] Errors are exceptions from `Common/Errors`; outward — `ProblemDetails` of four fields (except the empty `400` of the host filter and the `503` `text/plain` of a sky that is not built, §6); a new error code is a line in the table in `Atlas.Api/Platform/Errors`; services are interfaces, passed through the constructor.
- [ ] `openapi/v1.json` changed only where it was meant to.
- [ ] Comments per §11a; style per §11b.
- [ ] No secrets and no home-network addresses.
- [ ] There is a test of the use case; tests run on a copy of the database, not on the working one.
- [ ] Nothing from the anti-pattern table.

## Open

- How the copy of the database for tests is made and how long it takes.
- When the database becomes the reference one — the author will decide when version 1 is released (§67).
- ~~Our own `Result<T>` or a ready-made library~~ — decided: exceptions (§97, ADR 0008).
- Finding the `IEndpoint` implementations: reflection at startup or a code generator.
- ~~Whether architecture tests are needed~~ — decided: they are needed, without a library (§12; ADR 0008, addendum 2).
- A shared lock for the submission number and the session queue — before a second instance of the service (debt register, ADR 0010).
- The check "expression body — on one line" in `StyleTests` is a heuristic by lines and skips cases; an exact one is by the syntax tree, together with TD-15.
