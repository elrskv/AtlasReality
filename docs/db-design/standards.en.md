# Database design standards

- **Version:** 0.1
- **Status:** the assistant's proposal, awaiting the author's review. The author's decisions are marked **[D]** with a reference to the discussion paragraph; the rest are hypotheses
- **Date:** 8 December 2026
- **Russian version:** [`standards.ru.md`](standards.ru.md)

The rules by which the PostgreSQL schema of the product is written and changed. What exactly the tables hold is in [`../concept/model-02-table-schema.en.md`](../concept/model-02-table-schema.en.md); why data access is built this way is in [ADR 0003](../adr/0003-data-access-ef-core.en.md).

The standard writes down what has already taken shape in the probe 010 schema and adds rules for migrations.

## 1. Layers and owners

| Schema | What it is | Who changes it | May it be erased |
|---|---|---|---|
| `atlas` | The author's layer **[D, §28]** | EF Core migrations | **No [D, §35]** |
| `draft` | The draft from the dumps **[D, §28]** | Reload scripts | Yes, it is reloaded in full |
| `probe`, `probe_*` | One-off leftovers from probes | Probe code | Yes; the product does not depend on them |

- There are no foreign keys from `atlas` into `draft`: the draft gets erased. The `draft` tables refer to a knowledge by its id from `atlas.knowledge`.
- Product code does not read the probe schemas. If the product needs a probe's data, the data moves into `draft` through a reload script.
- A knowledge id is issued once and does not change **[D, §31]**.

## 2. Language and names

- Table and column names, code values and comments are in English **[D, §31]**. The content of the atlas in the author's version is in Russian **[D, §32]**.
- `snake_case`, no quotes, no abbreviations that are not in the glossary ([`../analysis/glossary.ru.md`](../analysis/glossary.ru.md) (Russian, with English code names)).
- A table is a singular noun: `knowledge`, `link`, `route_step`.
- The primary key is `id`. A foreign key is `<table>_id`; if there are two keys to the same table, the name states the role: `from_id`, `to_id`, `merged_into_id`.
- A point in time is `<what>_at`; a flag is `is_<what>`.
- A column holding a code is named by its meaning, not `type` or `status`: `origin`, `kind`, `verification`.
- Constraint and index names are the ones EF Core gives with `snake_case`: `pk_<table>`, `fk_<table>_<target>_<column>`, `ix_<table>_<columns>`, `ck_<table>_<meaning>`. In the probe 010 schema the names are different (`knowledge_wiki_page`, `link_active`); which names stay is decided by spec B001.

## 3. Types

| What | Type | Why |
|---|---|---|
| Record id | `integer generated always as identity`; `bigint` where billions of rows are possible | `always` prevents inserting an id by hand |
| Text | `text` | `varchar(n)` gains nothing; a length limit is a `check` constraint, when the meaning calls for one |
| Point in time | `timestamptz`, filled in by the database (`default now()`) | Without a time zone the time is ambiguous |
| Date without time | `date` | |
| Code from a short closed list | `text` and a `check` constraint | The list is changed by a one-line migration; an `enum` type in PostgreSQL is hard to change |
| A list that grows like data | A lookup table (`link_family`, `link_kind`) | Changes without a migration |
| A raw response from outside | `jsonb` | Only to store and to look at when debugging |
| Weight, share | `real` or `numeric` | For exact arithmetic — `numeric` |

- `jsonb` does not replace columns: everything that is searched or joined on is a separate column.
- `null` means "unknown" or "not applicable", and the column comment says which. A column that is always filled is declared `not null`.

## 4. Integrity

- Every table has a primary key.
- Inside `atlas` every reference is a foreign key.
- A rule that can be expressed as a constraint is expressed as a constraint: `check (from_id <> to_id)`, `check ((kind is null) = (kind_source is null))`. The code checks the same thing earlier, in order to answer clearly; the database is the last line of defence.
- Uniqueness by meaning is a unique index, partial where necessary: "one current description per knowledge" is `unique (knowledge_id) where is_current`.
- **Nothing is erased in the author's layer.** The previous value is marked (`is_current = false`, `retired_at`, `gone_at`), because the trail may refer to it. This is a hypothesis of proposal 02; the author approved only the requirement itself not to lose data (§35).

## 5. Comments

- Every table and every non-obvious column has a comment in the database (`comment on`, in EF Core — `HasComment`). The author looks at the schema in pgAdmin, and the comment is the only description there.
- A comment holds the meaning and the rule, not a retelling of the name: what `null` means, where the value comes from, who changes it.

## 6. Indexes

- An index is created for a query that exists, not "just in case". The migration comment says which query it serves.
- A foreign key that is joined on or used to find "who refers to this" gets an index.
- Before creating an index on a large table — `explain (analyze, buffers)` before and after; the numbers go into the migration description.
- Large draft tables are indexed after loading, not before.
- Search by meaning (pgvector), if it appears: quality is measured only by exact search; an index with default settings loses a third of the answers (probe 011).

## 7. Queries

- Parameters only. Concatenating strings with user input is forbidden.
- SQL is written by hand where LINQ does not fit: graph traversal, recursion, database functions, heavy joins with the draft ([ADR 0003](../adr/0003-data-access-ef-core.en.md)). Such SQL lives in the slice that uses it.
- A read query returns exactly the columns the response needs.
- A query in a loop ("N+1") is an error: one join or one query with a list of ids.
- A rule shared by the loading and the service lives in the database as a function (`atlas.norm`, `draft.first_ways`) and is not repeated anywhere in the code.
- The database container has 64 MB of shared memory: a heavy query is given `set max_parallel_workers_per_gather = 0`.

## 8. Migrations of the author's layer

1. One schema change is one EF Core migration, with a meaningful name. The migration is in the same commit as the code that needs it.
2. Before it is applied — a backup of the author's layer: `prototype\tools\db_backup\backup.ps1 -Scope author` **[D, §35]**.
3. A migration is first applied to a copy restored from the backup, and only then to the working database.
4. A migration is applied by a separate command. The service does not change the schema at startup; `EnsureCreated` and `Migrate()` at startup are forbidden.
5. Before it is applied, the migration's SQL is read (`dotnet ef migrations script`), not only the C# code.
6. Migrations go forward only. A change that removes something goes in three steps, as separate migrations: add the new → move the data and switch the code → remove the old.
7. **Without a fresh verified backup and the author's explicit consent, the following is not done in `atlas`: `drop`, `truncate`, dropping a column, narrowing a type, `delete` without a condition [D, §35].**
8. Functions, views and constraints that EF Core does not derive itself are written in the migration as SQL.

## 9. The draft

- The draft is created and reloaded by scripts; EF Core maps its tables as read-only and does not include them in migrations.
- A reload script can be run again without harm.
- The reload is followed by derived steps (kind of knowledge, synonyms, areas, first ways). Their order is written down in one place; today that is `CLAUDE.md`, in the product — the loader script.
- Before a reload — a backup of the author's layer **[D, §35]**.

## 10. What to check before handing over a schema change

- [ ] Names are English, `snake_case`, per the glossary.
- [ ] The table has a key, references are foreign keys, what is required is `not null`.
- [ ] Codes are closed by a `check`, rules are constraints.
- [ ] Comments on the table and on non-obvious columns.
- [ ] Indexes are for named queries, with `explain` numbers on large tables.
- [ ] The migration erases nothing; if it does — there is a backup and the author's consent.
- [ ] The migration has been applied to a restored copy.
- [ ] There are no references from `atlas` into `draft` or into the probe schemas.

## Open

- Index and constraint names: as EF Core gives them or as in the probe 010 schema.
- How the first migration adopts the existing `atlas` schema with the author's data.
- Whether an `updated_at` column is needed: rows in the author's layer are almost never edited; the previous value is marked, not overwritten.
