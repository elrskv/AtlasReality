---
name: devops
description: How the Atlas of Knowledge environment runs on the author's PC - Docker containers (PostgreSQL, pgAdmin, the port proxy), backups, launch configurations, test instances that cannot write, the Windows firewall rule for the phone, git and the public GitLab repository. Use before starting or stopping services, touching containers or volumes, changing ports or firewall, setting up builds or CI, or pushing.
---

# Running Atlas of Knowledge

One developer, one Windows PC, a home network. Nothing here is a production cluster; the only thing that cannot be lost is the database. The current facts (container names, ports, scripts) are in `CLAUDE.md`, sections "Прототип" and "Данные в базе терять нельзя" - read them before acting; this skill is the list of rules.

## Never without the author's explicit consent in the chat

- Anything that can destroy the database: see the `db-design` skill. The database is the Windows service `postgresql-x64-19`, data in `D:\Postgres\18\data` (ADR 0007); its settings, restarts and data folder are the author's to approve.
- Windows firewall or other system/security settings. The only allowed change is `prototype\service\tools\open_for_phone.ps1` (port 5080 from the home subnet, `-Undo` to remove), which the author permitted; the Windows administrator prompt is confirmed by the author at the PC, never by the assistant.
- Downloading anything: datasets, dumps, installers, container images that are not on disk. Ask, naming the file, the source and the size.
- Opening a port to anything wider than this PC or the home subnet.

## Containers

- The database is not in Docker since 9 December (ADR 0007): PostgreSQL 19 Windows service on `127.0.0.1:5433`.
- Removed on 15 December on the author's word (§162): `atlas-pg-probe` with volume `atlas_pg_probe` (probe 011 vectors), `atlas-pg-port`, `atlas-embed`, `atlas-embed-big` with volume `atlas_embed` and their images. Probe 011 can be recomputed if ever needed.
- Docker's disk `D:\DockerResources\DockerDesktopWSL\disk\docker_data.vhdx` does not shrink by itself: after deleting data, quit Docker Desktop, `wsl --shutdown`, then in an admin window `diskpart`: `select vdisk file="…"`, `attach vdisk readonly`, `compact vdisk`, `detach vdisk`. 292 GB → 2.9 GB on 15 December.
- `atlas-pgadmin` - `http://127.0.0.1:5050`, this PC only; its server points to `host.docker.internal:5433`.
- `docker rm` of a container is safe (the volume stays). `docker volume rm` and `docker system prune --volumes` are not.
- `docker` may be missing from PATH: `%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe`.

## Running services

- Servers are configured in `.claude/launch.json`. `product` 5090 and anything on the working database start only through `preview_start` (the author approves at the PC). Test servers on database copies (5091–5097, 5173–5175, 5190–5193, `qa-*`) may also start in the background from the shell with exactly the entry's settings (§172); whoever starts one stops it.
- To check anything that writes, use an instance that cannot write: `service-test` (5081, AI from `replay` files), `service-test-ai` (5082, the real AI), `service-next` (5083, a fresh build next to the working service). Testing agents get only these.
- The working service (`service`, port 5080) writes to the author's layer: never use it for checks.
- The AI is `claude -p` on the author's subscription, shared with the author's work: do not run generation in loops or in bulk without saying how many calls it will take.

## The tester's environment (journal §134)

- The tester tests exactly a named, pushed commit, on its own ports and its own database; developers keep `product-test*` (5091-5094, `atlas_test`, `atlas_try`).
- Deploy: `powershell -ExecutionPolicy Bypass -File src\tools\Deploy-Qa.ps1 -Commit <hash>` - run by the tester or by the session that owns the commit. It refuses a commit not on `origin/main`, edits in the QA checkout and a running `qa-*` instance (stop them first). It builds the service into `data\qa\service` and the sky into `data\qa\checkout\src\sky\dist` from a detached worktree `data\qa\checkout`, migrates `atlas_qa` and writes `data\qa\deployed.json`.
- Instances, all on 127.0.0.1 only: `qa-write` (5190, writes to `atlas_qa`, AI from replay files), `qa-replay` (5191, cannot write), `qa-ai` (5192, cannot write, real AI - mind the subscription).
- `atlas_qa` is a marked copy (`New-Copy.ps1`). `-ResetDatabase` makes it anew from `atlas_seed` and loses what the tester wrote. Before a deploy that resets it or brings new migrations, the backend session tells the QA session what changes and when.

## Backups

- `powershell -File prototype\tools\db_backup\backup.ps1 -Scope author` (seconds) or `-Scope full`; verify by restoring: `verify.ps1 -Name <file>`.
- Backups live in `data\backup\` on drive D, the same physical disk as the database. There is no copy outside this PC - that is the author's decision. The scripts use `pg_dump`/`psql` from the service's folder.

## Git

- Remote `origin` is a **public** GitLab repository, branch `main`. Nothing private is committed: no passwords, keys, home-network details beyond what is already documented, no contents of `data\`.
- The author's decisions are committed right away; approvals and acceptances of specs are separate commits. Commit messages are in English.
- The local git identity of this repository is a GitLab noreply address; the global identity on this machine is the author's work identity and must not get into commits here.
- No CI exists yet. When it is added, it must not need secrets from this PC and must not touch the author's database.

## Shell traps on this machine

- After a Bash command with `cd`, return to the repository root: the `spec_gate.py` hook is called by a relative path.
- Windows PowerShell 5.1 mangles double quotes in `docker exec sh -c` arguments.
- Node.js is needed only for development tooling (the client build, OMC hooks); the service does not need it at run time.
