---
name: devops
description: How the Atlas of Knowledge environment runs on the author's PC - Docker containers (PostgreSQL, pgAdmin, the port proxy), backups, launch configurations, test instances that cannot write, the Windows firewall rule for the phone, git and the public GitLab repository. Use before starting or stopping services, touching containers or volumes, changing ports or firewall, setting up builds or CI, or pushing.
---

# Running Atlas of Knowledge

One developer, one Windows PC, a home network. Nothing here is a production cluster; the only thing that cannot be lost is the database. The current facts (container names, ports, scripts) are in `CLAUDE.md`, sections "Прототип" and "Данные в базе терять нельзя" - read them before acting; this skill is the list of rules.

## Never without the author's explicit consent in the chat

- Anything that can destroy the database: see the `db-design` skill. The volume `atlas_pg_probe` is the database.
- Windows firewall or other system/security settings. The only allowed change is `prototype\service\tools\open_for_phone.ps1` (port 5080 from the home subnet, `-Undo` to remove), which the author permitted; the Windows administrator prompt is confirmed by the author at the PC, never by the assistant.
- Downloading anything: datasets, dumps, installers, container images that are not on disk. Ask, naming the file, the source and the size.
- Opening a port to anything wider than this PC or the home subnet.

## Containers

- `atlas-pg-probe` - PostgreSQL 18 (image `postgres:18`, volume `atlas_pg_probe`, no published port). pgvector is installed inside the container: after re-creating the container it must be installed again.
- `atlas-pg-port` - gives the database to the host on `127.0.0.1:5433`; start with `bash prototype/service/tools/pg_port.sh`.
- `atlas-pgadmin` - `http://127.0.0.1:5050`, this PC only.
- `docker rm` of a container is safe (the volume stays). `docker volume rm` and `docker system prune --volumes` are not.
- `docker` may be missing from PATH: `%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin\docker.exe`.

## Running services

- Dev servers are started through `.claude/launch.json` configurations, not through Bash.
- To check anything that writes, use an instance that cannot write: `service-test` (5081, AI from `replay` files), `service-test-ai` (5082, the real AI), `service-next` (5083, a fresh build next to the working service). Testing agents get only these.
- The working service (`service`, port 5080) writes to the author's layer: never use it for checks.
- The AI is `claude -p` on the author's subscription, shared with the author's work: do not run generation in loops or in bulk without saying how many calls it will take.

## Backups

- `powershell -File prototype\tools\db_backup\backup.ps1 -Scope author` (seconds) or `-Scope full`; verify by restoring: `verify.ps1 -Name <file>`.
- Backups live in `data\backup\` on another physical disk. There is no copy outside this PC - that is the author's decision.

## Git

- Remote `origin` is a **public** GitLab repository, branch `main`. Nothing private is committed: no passwords, keys, home-network details beyond what is already documented, no contents of `data\`.
- The author's decisions are committed right away; approvals and acceptances of specs are separate commits. Commit messages are in English.
- The local git identity of this repository is a GitLab noreply address; the global identity on this machine is the author's work identity and must not get into commits here.
- No CI exists yet. When it is added, it must not need secrets from this PC and must not touch the author's database.

## Shell traps on this machine

- After a Bash command with `cd`, return to the repository root: the `spec_gate.py` hook is called by a relative path.
- Windows PowerShell 5.1 mangles double quotes in `docker exec sh -c` arguments.
- Node.js is needed only for development tooling (the client build, OMC hooks); the service does not need it at run time.
