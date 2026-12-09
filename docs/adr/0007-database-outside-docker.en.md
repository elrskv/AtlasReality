# ADR 0007 — the database lives outside Docker: PostgreSQL as a Windows service, data as a folder on drive D

- **Status:** accepted (§86); carried out on 9 December 2026
- **Date:** 9 December 2026
- **Basis:** the author's words (discussion 2, §84): "just move it out of Docker's structures"; §86: "installed Postgres 19. move it"; "we must not lose these databases" (§35)
- **Russian version:** [`0007-database-outside-docker.ru.md`](0007-database-outside-docker.ru.md)

## Context

The `atlas_probe` database lives in the Docker volume `atlas_pg_probe`. The volume sits inside one Docker Desktop file, `D:\DockerResources\DockerDesktopWSL\disk\docker_data.vhdx` (59 GB). Reinstalling or resetting Docker Desktop may delete that file together with the database. On 9 December Docker did not start because of folder permissions, and a reinstall was the next step. The database itself is 26 GB: the author's layer is 305 MB, the draft 6.2 GB, and the probe 011 vectors (`probe_vec`) 19 GB. Extensions: `pg_trgm` and `vector` (pgvector 0.8.7); only `probe_vec` needs `vector`.

## Decision

The author decided (§84): the Docker disk is not copied to another drive; the database is moved out of Docker's structures. The author accepted the proposal (§86) and installed PostgreSQL 19 as a Windows service: binaries and data in `D:\Postgres\18` (the folder is named "18", the version is 19.0), service `postgresql-x64-19`.

**Outcome (9 December):** the full backup was restored in 2 minutes; all 69 tables match by row count, the functions and 92 indexes are in place; the containers `atlas-pg-probe` and `atlas-pg-port` are stopped, the volume is intact.

## Assistant's proposals

1. **PostgreSQL is installed in Windows as a service**, with data in a plain folder (as done: version 19, `D:\Postgres\18\data`). The service listens on `127.0.0.1:5433`, the same address the `atlas-pg-port` container has now. The probe service, the product and the backup tools do not change; only what sits behind the address does.
2. **The move is a restore:** the full `pg_dump` backup (taken on 9 December) is restored into the new service. Then the row counts of all tables are compared with the working database, as `verify.ps1` does. Only after that check is the `atlas-pg-probe` container stopped. The Docker volume is not deleted until the author says so.
3. **`probe_vec` does not move.** Probe 011 is closed, and on Windows pgvector has to be built from source. The schema stays in the Docker volume and in the full backup.
4. **pgAdmin** stays in Docker and connects to the service through `host.docker.internal:5433`. If Docker goes away, the database keeps working.
5. The author downloaded and installed it (§86).
6. The scripts `prototype/tools/db_backup/*.ps1` and the `devops` skill switch from `docker exec` to the service's own `pg_dump` and `psql`. The password stays in `data\pg\postgres-password.txt`.
7. **Assistant's choices during the move:** the database collation is ICU `ru-RU` (Docker had Linux `en_US.utf8`, which Windows lacks; equality and the `norm` indexes are unaffected, only the order of rows in results changes — now Russian order); the service listens on `localhost` only; `shared_buffers` 2 GB, `effective_cache_size` 8 GB, `work_mem` 64 MB, `maintenance_work_mem` 1 GB, `max_wal_size` 4 GB — set with `alter system`.

## Rejected

- **Bind-mount a Windows folder into the container as the data directory.** PostgreSQL requires mode `0700` on the directory and the `postgres` owner. Docker Desktop's file sharing cannot provide that, and writes through it are slow.
- **A separate WSL virtual disk for the database (`wsl --mount --vhd`).** It needs administrator rights at every start, and the database again sits inside a single disk file.
- **A separate WSL distribution with PostgreSQL.** This is the best option if pgvector is needed. But the database again lives inside a disk file, and WSL shuts idle distributions down, so it also needs a start at logon.
- **Copy the Docker disk to another drive.** Rejected by the author (§84).

## Consequences

- Reinstalling, resetting or breaking Docker Desktop does not touch the database. The data directory is visible in Explorer, and backups are taken as before.
- The database and its backups are still on the same physical drive D. There is no copy off this PC; that is the author's decision (§35).
- Vector search (pgvector) is unavailable in the Windows service until it is built. Version 1 of the product does not need it: no vector search until a need is proven.
- Product tests (`atlas_test`, copies via `template atlas_seed`) work on the service the same way.
- The move takes about an hour: restoring the draft with its indexes, then the check. The probe service is stopped for that time.

## When to revisit

If the working database needs pgvector: a WSL distribution or building the extension. If the product moves to another machine or into a container for deployment.

## What is left

- The Docker volume `atlas_pg_probe` and the container `atlas-pg-probe` are kept stopped: they hold the probe 011 vectors. Delete them only on the author's word.
