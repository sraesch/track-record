# ADR 0004: Database schema conventions

**Status:** proposed · **Date:** 2026-11-21

## Context

The schema has to enforce the core invariants (immutability, versioning,
idempotency, run lifecycle) no matter which backend code writes to it. The
schema itself is in [db/](../../db/README.md); this ADR records the rules
behind it.

## Decision

- **Plain SQL migrations** `db/migrations/NNNN_name.sql`, applied in order,
  one transaction each, by `db/migrate.sh`
  ([ADR 0006](0006-database-image.md)). The naming also works with `sqlx`.
- **Client UUIDs as primary keys of results** (runs, case executions,
  samples, series, attachments), so a retried upload hits the existing row
  (FR-3). Definitions and dimensions use `bigint` identities.
- **Immutability in the database** (FR-6, FR-8): a statement-level trigger
  rejects `UPDATE`, `DELETE` and `TRUNCATE` on definitions, dimensions and
  results, so the invariants hold for buggy or future writers too. On
  `run`, only status, end time and validity can change.
- **Hard delete only through `delete_run()`** (FR-10), which sets a
  transaction-local flag that lets the cascade through.
- **Deduplication and versioning in `ensure_*` functions**, which return
  the matching row or create it and lock the parent row, so concurrent
  uploads get consistent version numbers. Harness-sent definitions (suites,
  scenarios), environments and test cases are deduplicated by content hash,
  so an old definition returns its old version. Aliases, edited in the UI,
  get a new version unless the content equals the latest.
- **Metrics and derived metrics have one definition, no versions**
  ([ADR 0018](0018-metrics-without-versions.md),
  [ADR 0017](0017-derived-metrics-without-versions.md), which replaced the
  versions this ADR first described). They are written only through their
  database functions.
- **Alias values are JSON scalars** (`jsonb`), so aliases of parameter
  values keep their type: `10` and `"10"` differ.
- **Units are stored as symbols** (FR-13a) on metrics, series x-dimensions
  and numeric parameters. The `unit` table is the predefined catalogue with
  one conversion factor per unit; symbols outside it are accepted and not
  converted. Units that need an offset (°C) are not in the catalogue.
- **One environment table for both roles** (shared environment, client
  device details), deduplicated by fingerprint. A device detail change is a
  new `device_environment_id` on the same `client_device_id`.
- **Corrections are new case executions** with `supersedes_id` (FR-6), also
  in finished runs; `current_case_execution` hides superseded rows.
- **Run lifecycle in the database** (FR-1, FR-2): runs start `running`,
  move once to a terminal status and accept case executions only while
  running. `abort_stale_runs(timeout)` counts server time (`created_at`) of
  the last upload, never the measured `started_at`, so runs uploaded after
  the fact or imported are not aborted.
- **Raw values only:** finite measurements, one series per sample and
  metric. Anything computed is a derived metric.
- **Series completeness** ([ADR 0002](0002-series-storage.md)): a deferred
  constraint trigger checks at commit that a new series has exactly
  `point_count` points and that x never decreases; later points are
  rejected.
- **Custom SQLSTATEs** `TR001` and up (see
  [db/README.md](../../db/README.md#error-codes)).
- **pgTAP tests** in `db/tests/`, run by `db/test.sh` in a throwaway
  PostgreSQL 18 container.

## Consequences

- The flag in `delete_run()` guards against mistakes, not against a client
  that sets it on purpose. Database roles and grants can add a hard barrier
  later.
- Deleting a large run cascades through every point row and may take a
  while; acceptable for a rare, manual action.
- Some ingestion logic (dedup, versioning) lives in SQL functions rather
  than in Rust.
