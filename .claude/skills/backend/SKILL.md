---
name: backend
description: Rules for the product's .NET service (src/, C#) - feature slices, MediatR commands and queries, EF Core, Minimal API endpoints, IDistributedCache, the AI gateway. Use before writing, changing or reviewing any C# code of the product, and when planning the backend part of a spec.
paths: "src/**/*.cs, src/**/*.csproj, src/**/*.props, src/**/appsettings*.json"
---

# Backend of Atlas of Knowledge

The source of truth is in `docs/`; this skill tells you what to read and what must never be broken. Read before writing code:

1. `docs/code-design/backend.ru.md` - the code standard (layout, slice anatomy, CQRS table, EF Core rules, anti-patterns, the checklist in section 14).
2. `docs/adr/README.ru.md` and the ADRs it lists - why the service is built this way. The mediator library is MediatR 12.5.0, the last version under Apache 2.0 (ADR 0005, author's decision, section 67): pin it exactly as `[12.5.0]`, never upgrade to 13 or later - that is a commercial license.
3. `docs/analysis/glossary.ru.md` - names. A type or column name that is not in the glossary goes into the glossary first.
4. The spec you are implementing, in `docs/specs/backend/` (numbers `B001`…). No approved spec - no code in `src/` (the `spec_gate.py` hook blocks it; do not work around it).

## Invariants

- Four assemblies (ADR 0008, author's decisions §97 and §104): `Atlas.Domain`, `Atlas.Application` (commands, queries, handlers, validators; no ASP.NET Core), `Atlas.Infrastructure` (EF Core, SQL readers, AI; no ASP.NET Core), `Atlas.Api` (host, endpoints, request bodies, error mapping, session trail). A use case is a folder `Features/<Feature>/<Scenario>/` with one type per file, except that an Application use case may keep its command or query, validator, handler and records in one `Command.cs`/`Query.cs` (§141, ADR 0008 addendum 3); its endpoint lives in the mirror folder of `Atlas.Api`. A new slice edits no shared file. `ArchitectureTests` guard the boundaries.
- A query handler never writes. A command returns exactly what the page shows after the write, never an entity.
- Slices depend on the project's own `ICommand<T>` / `IQuery<T>`, not on the mediator library.
- Handlers use `IAtlasDb` (commands) or `IAtlasReadDb` / a reader (queries): no generic repository, no pass-through services, no AutoMapper. Own services sit behind interfaces and come through the constructor; no `new` of services (§97).
- Reads are `Select` projections on the read context; no `Include`, no query in a loop.
- The AI is called outside the database transaction; the write that follows is one transaction; every call is stored in `atlas.generation`. A command that calls the AI is not cancelled by the HTTP connection (author's decision, section 60).
- Failures are exceptions from `Application/Common/Errors` (one per problem code), mapped in one place in `Atlas.Api/Platform/Errors` to `ProblemDetails` with exactly `type`, `title`, `status`, `detail`; no `Result<T>` (§97). Input checks: Minimal API attributes for shape, FluentValidation `[12.2.0]` validators for command rules (ADR 0008, addendum 1).
- Async only. English code and comments. No secrets, passwords or home-network addresses: the repository is public.
- Tests run on a copy of the reference database (author's decision, section 67; until version 1 is released - a copy of the present database) and never on the working one. A use case is tested through HTTP, with the AI in `replay` mode.

## How to work

- The author is a senior .NET developer and reads the code personally. Do not explain common knowledge; do explain a non-obvious choice in one line with the ADR or discussion section number.
- If the standard and the task disagree, stop and say so: the fix is a change to the standard or a new ADR (`/adr-new`), not a silent exception.
- Check before saying "done": `dotnet build` with warnings as errors, the tests, and the write paths on an instance that cannot write (`Atlas:ForceDry=true`). Never verify a writing use case against the working instance.
- After `dotnet` commands run through Bash with `cd`, return the shell to the repository root: the `spec_gate.py` hook is called by a relative path.
- .NET 11, EF Core 11 and the mediator libraries are newer than what you remember best. When an API detail matters, look it up (Microsoft Learn, the package's repository) instead of relying on memory.
- After implementing a spec, run the `spec-reviewer` agent before reporting to the author.
