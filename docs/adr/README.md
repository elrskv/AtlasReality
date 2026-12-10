# Architecture decisions (ADR)

Russian version: [`README.ru.md`](README.ru.md).

This folder records decisions about how the product is built: what was decided, why, what was turned down, and when the decision should be revisited. One file — one decision.

## How an ADR differs from its neighbours

| Document | Answers the question | Where |
|---|---|---|
| Constitution | Which principles no spec and no ADR may break | [`../constitution.en.md`](../constitution.en.md) |
| Spec | What we are building and by what criteria the work is accepted | [`../specs/`](../specs/) |
| ADR | Why the product is built this way and not another | here |
| Standard | How to write code and schema once the decision has been made | [`../code-design/`](../code-design/), [`../db-design/`](../db-design/) |
| Analysis | What happens in the domain: terms, scenarios | [`../analysis/`](../analysis/) |
| Probe | What a measurement or throwaway code showed | [`../probes/`](../probes/) |

A spec links to ADRs and standards and does not retell them.

## Rules

- File name: `NNNN-short-name.ru.md` and `NNNN-short-name.en.md`, a four-digit number in sequence. Template: [`_template.ru.md`](_template.ru.md) (Russian).
- When the author hands a choice over to the assistant ("decide yourself", §41, §64), the status is **chosen by the assistant; the author can cancel it**.
- Statuses: **proposed** → **accepted** or **rejected**; later — **superseded** by an ADR with a different number.
- "Accepted" is set only on the author's words, with a link to the discussion paragraph. Everything the assistant added sits in the "The assistant's proposals" section of the same file and remains a hypothesis.
- An ADR does not contradict the articles of the constitution. A decision that does is a question to the author about an amendment, not an ADR.
- An accepted decision is not rewritten. If minds change — a new ADR, and the previous one gets the status "superseded".
- An ADR is short: one page. Details on how to write code are in the standards.
- A new ADR is created by the `/adr-new` skill.

## Registry

| No. | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-backend-application-shape.en.md) | One service on .NET 11, code by feature, Minimal API | accepted (§63) | 08.12.2026 |
| [0002](0002-mediator-and-cqrs.en.md) | Requests go through a mediator; commands and queries are separated | accepted (§63) | 08.12.2026 |
| [0003](0003-data-access-ef-core.en.md) | Data access: EF Core for the author's layer, SQL where it is needed | accepted (§63) | 08.12.2026 |
| [0004](0004-distributed-cache.en.md) | Cache and session — through `IDistributedCache` | accepted (§52, §63) | 08.12.2026 |
| [0005](0005-mediator-library-license.en.md) | The mediator library: MediatR 12.5.0, the last one under Apache 2.0 | accepted (§67) | 08.12.2026 |
| [0006](0006-frontend-stack.en.md) | The client stays on the web; the stack of the sky | **accepted** for the platform and the rendering stack (§69); windows on Preact are the assistant's choice; addendum 1 (§111, 10.12.2026): our own WebGPU device, no silent fallback; addendum 2 (§124, 11.12.2026): the simple mode on WebGL 2 for devices without WebGPU (the phone over http), the client picks the tier by capability | 08.12.2026 |
| [0007](0007-database-outside-docker.en.md) | The database outside Docker: PostgreSQL as a Windows service, data as a folder on drive D | **accepted** (§86), done | 09.12.2026 |
| [0008](0008-backend-assemblies-and-style.en.md) | The service is four assemblies (Domain, Application, Infrastructure, Api); a scenario is a folder, one type per file; endpoints in Api, Application without ASP.NET Core; services behind interfaces; errors are exceptions | **accepted** (§96–97, §101, §104); the design was written by Opus, addendum 2 by Fable; Fable and Opus reviews done, awaits a GPT check | 09.12.2026 |
