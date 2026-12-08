# ADR 0005 — Which mediator library: the MediatR license

- **Status:** proposed, awaiting the author's decision
- **Date:** 8 December 2026
- **Basis:** the author named MediatR (discussion 2, §63); the author said nothing about the license
- **Russian version:** [`0005-mediator-library-license.ru.md`](0005-mediator-library-license.ru.md)

## Context

The author named MediatR. Starting with version 13.0.0 the library is no longer free: it is published by Lucky Penny Software under a commercial license. Versions before 13 remain under Apache 2.0.

What is known as of 8 December 2026 (the mediatr.io site and NuGet):

- The latest version is 15.0.0.
- **The Community license is free of charge** for individuals and organisations with annual revenue under 5 million dollars and outside funding of no more than 10 million. There is no approval step: registration on the site and confirmation of the terms. The author meets the terms.
- **A key is issued for 12 months**; every year the terms are confirmed again and a new key is issued.
- **Without a key the library works** without restrictions, but writes license warnings and errors to the log.
- The key is set in code (`cfg.LicenseKey`) or through the `MEDIATR_LICENSE_KEY` environment variable.

What the site does not say: whether the key counts as a secret. The repository is public, so the key is not put into it in any case.

## Options

| | Option | Cost | What we get |
|---|---|---|---|
| A | MediatR 15 and a Community key | Registration; a new key once a year; the key is stored outside the repository | Exactly the library the author named and knows |
| B | MediatR 12.5, the last one under Apache 2.0 | The version is frozen: there will be no fixes | No registration and no key; the same familiar API |
| C | `Mediator` (martinothamar), MIT license | A different library; handlers are singletons by default, the lifetime has to be set explicitly; pipeline steps are registered differently | Free forever; code generation at build time instead of reflection; the "no handler" error is caught at build time; `ICommand` and `IQuery` are already there |
| D | Our own mediator, about a hundred lines | We write and maintain it ourselves | Not a single dependency |

## The assistant's proposal

**Option A**, if it is MediatR specifically that matters to the author: the author meets the license terms, and the cost is a registration and a reminder once a year.

**Option C**, if what matters to the author is the technique and not the brand: the API is almost the same, the license cannot change retroactively, and the build-time check is useful where the code is written by an AI. The stable version is 3.0; it builds for .NET 8 and .NET Standard 2.0; the assistant has not tested it with .NET 11.

The assistant does not recommend option B: a new project on a frozen library. Option D is the fallback.

To keep the choice from being expensive, the slices depend on their own interfaces `ICommand<T>` and `IQuery<T>` ([ADR 0002](0002-mediator-and-cqrs.en.md)). Swapping the library then means editing a few shared files.

## What is needed from the author

One word: **A**, **B**, **C** or **D**. If A is chosen — register on mediatr.io and get a key; the assistant cannot do this.

## When to revisit

- The terms of the Community license have changed — come back to this table.
