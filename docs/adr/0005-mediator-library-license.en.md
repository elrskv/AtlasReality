# ADR 0005 — The mediator library: MediatR 12.5.0

- **Status:** accepted (discussion 2, §67)
- **Date:** 8 December 2026
- **Basis:** the author named MediatR (§63); about the license the author said: "let's install the last free MediatR" (§67)
- **Russian version:** [`0005-mediator-library-license.ru.md`](0005-mediator-library-license.ru.md)

## Context

The author named MediatR. Starting with version 13.0.0 the library is no longer free: it is published by Lucky Penny Software under a commercial license. Versions before 13 remain under Apache 2.0.

What is known as of 8 December 2026 (the mediatr.io site and NuGet):

- The latest version is 15.0.0. The last one under Apache 2.0 is 12.5.0; the next one is 13.0.0.
- The Community license of the new versions is free of charge with annual revenue under 5 million dollars, but requires registration; a key is issued for 12 months. The revenue limit is not the only condition (there are limits on outside funding and on kinds of organisation): on a return to option A, eligibility for Community is checked again against the vendor's terms (mediatr.io, pricing section).
- Without a key the new versions work, but write license warnings to the log.

## The author's decision

**MediatR 12.5.0** — the last free version (option B).

## The options that were considered

| | Option | Cost | What we get |
|---|---|---|---|
| A | MediatR 15 and a Community key | Registration; a new key once a year; the key is stored outside the repository | The current version of the library |
| **B** | **MediatR 12.5.0, the last one under Apache 2.0** | The version is frozen: there will be no fixes | No registration and no key; the familiar API |
| C | `Mediator` (martinothamar), MIT license | A different library; handlers are singletons by default; pipeline steps are registered differently | Free; code generation at build time; the "no handler" error is caught at build time |
| D | Our own mediator, about a hundred lines | We write and maintain it ourselves | Not a single dependency |

The assistant proposed A or C and advised against B: a new project on a frozen library. The author chose B.

## What was checked

8 December 2026, a trial project outside the repository:

- On NuGet the 12.5.0 package has the license `Apache-2.0`.
- The package is built for .NET 6 and .NET Standard 2.0; on .NET 11 (SDK 11.0.100) the project builds, a request through `IMediator.Send` is executed, and our own marker `IQuery<T>` on top of `IRequest<T>` works.
- `dotnet list package --vulnerable --include-transitive` finds no vulnerable packages.

Not checked: pipeline steps (`IPipelineBehavior`) and behaviour under load.

## The assistant's proposals

The author has not approved them.

- **The version is pinned exactly:** `[12.5.0]` in `Directory.Packages.props`. The usual notation `12.5.0` lets update tools suggest 13 and above — and that is a different license.
- **The package is added together with the service project** — by the first approved spec: code in `src/` is not written without a spec.
- **The slices depend on their own interfaces** `ICommand<T>` and `IQuery<T>` ([ADR 0002](0002-mediator-and-cqrs.en.md)), not on the library. What a replacement touches: the `ICommand`/`IQuery` markers and handler interfaces (they inherit MediatR's interfaces), the pipeline behaviors, the registration and the `ISender` parameter of each endpoint; not the handler bodies or the messages. For options C and D this is an estimate, not a check: their own dispatch and pipeline rules are tried on one writing slice with `ForceDry` (endpoint, handler, registration, rollback) before the rest is changed.
- **A vulnerability check** (`dotnet list package --vulnerable`) is part of the build: there will be no fixes for 12.5.0, so a problem has to be noticed at once.

## Consequences

- There is no registration, no key and no yearly renewal.
- The library will get no new features and no fixes. It may not support what is added to .NET after 11.

## When to revisit

- A vulnerability is found in 12.5.0, or it stops building with a new version of .NET. That is a reason to open a revision, not permission to switch libraries: MediatR is fixed by article 22 of the constitution, so a move to C or D comes only after an amendment to it accepted by the author; option A — if the author decides to register.
- A feature is needed that 12.5.0 does not have.
