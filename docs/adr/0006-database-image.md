# ADR 0006: Database image and migration runner

**Status:** proposed · **Date:** 2026-11-21

## Context

Track Record runs on Kubernetes with Helm (NFR-1). The schema is a series
of plain SQL migrations ([ADR 0004](0004-database-schema.md)), so far only
applied to throwaway test databases. A deployment needs a database server
with the schema and a way to upgrade an existing database when new
migrations ship. Both must work without the Rust backend, which did not
exist yet.

## Decision

- **One image, `track-record-db`**, on top of the official `postgres:18`,
  with the migrations and the migration runner. Default database
  `track_record`.
- **Our own runner `db/migrate.sh`** (`track-record-migrate` in the image)
  applies pending migrations in order, each in one transaction with its row
  in `schema_migration` (version, name, SHA-256, time). It uses the
  standard libpq variables (`PGHOST`, ...).
- **Refuse instead of guessing:** the runner stops if an applied migration
  changed (checksum) or is missing (database newer than the image). This
  also enforces that merged migrations are never edited.
- **Safe to run concurrently:** every transaction takes the same advisory
  lock and checks again under it.
- **Two uses of the image:** as the database server, which applies all
  migrations on first start with an empty data directory (`initdb.d`), and
  as a migration job against any PostgreSQL 18 database, for upgrades or a
  database the image does not run (e.g. a managed one).
- **Tests use the same runner:** `db/test.sh` migrates with it;
  `db/image-test.sh` checks first start, a no-op rerun, refusal of changed
  and missing migrations, and an upgrade.

## Consequences

- `postgres:18` is a moving tag; builds are not reproducible to the byte.
  Pin a digest if that matters.
- Restarting the server with a newer image does not migrate; upgrades
  always need the migration job.
- `schema_migration` is our own format, not a Rust migration library's. If
  the backend ever migrates itself (e.g. with `sqlx`), it has to take over
  or convert this table.
- The image is about 700 MB, almost all of it the base image.
- Publishing is [ADR 0007](0007-image-publishing.md); the Helm chart runs
  the migration job ([ADR 0021](0021-helm-chart.md)).
