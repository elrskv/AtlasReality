# ADR 0004 — Cache and session — through `IDistributedCache`

- **Status:** accepted
- **Date:** 8 December 2026
- **Basis:** the author's words (discussion 2, §52 and §63)
- **Russian version:** [`0004-distributed-cache.ru.md`](0004-distributed-cache.ru.md)

## Context

The author's trail over a sitting — the flights between stars — the author decided to keep in the session and in the cache, not in the database (§52): one row per star goes to the database on first entry. The probe 017 service is built exactly this way: an ASP.NET Core session on top of `IDistributedCache`, with process memory as the store.

## Decision

Said by the author: **`IDistributedCache`** (§63); the trail is in the session and in the cache (§52).

## The assistant's proposals

Hypotheses until the author approves them.

- **The code depends only on the interface.** Today process memory is behind it, later Redis — by replacing one registration in `Program.cs`.
- **The cache is not a source of truth.** Everything that must not be lost is written to the author's layer. Losing the cache costs the author the trail of the current sitting and nothing more.
- **Every entry has a lifetime.** There are no "forever" entries.
- **Keys with a prefix and a version:** `atlas:v1:<what>:<number>`. A change in the shape of a value means a new version in the key; old entries live out their lifetime.
- **Values are JSON** (`System.Text.Json`).
- **For computed data** (as opposed to the session) it is worth taking `HybridCache` from .NET: it works on top of the same `IDistributedCache`, adds an in-memory layer and protects against concurrent recomputation of the same key. Whether a cache of computed data will be needed at all is for a measurement to show: reading a knowledge from the database takes 0.01–0.02 s.

## What was turned down

- **`IMemoryCache` directly.** It ties the code to a single process; replacing it later means editing every place it is used.
- **Redis from day one.** One more container for the sake of one user.
- **The whole trail in the database.** Rejected by the author (§52).

## Consequences

- A service restart erases the trail of the current sitting as long as the store is memory. This is known and accepted.
- There is no need to cache query responses in advance: first a measurement, then a cache.

## When to revisit

- The trail has to survive a restart or be shared between two instances of the service — Redis is plugged in.
