# ADR 0008: Backend service

**Status:** proposed · **Date:** 2026-11-21

## Context

[ADR 0001](0001-technology-stack.md) chose Rust for all services but left
the crates, the repo layout and how long operations run open. The schema
already enforces the core invariants ([ADR 0004](0004-database-schema.md)).
The backend adds the REST API (OpenAPI, FR-4), API tokens, the UI-only
operations (FR-9, FR-10), attachments ([ADR 0003](0003-attachment-storage.md)),
the stale-run timeout (FR-2), analysis and the MCP server, and must stay
stateless (NFR-1).

## Decision

### Layout and crates

- **Cargo workspace in `backend/` with two crates:** `track-record-core`,
  pure domain logic without I/O (units, statistics, series operations, the
  DSL, charts), easy to unit test and compilable to WebAssembly later; and
  `track-record-server`, one binary for REST API, MCP server and jobs.
- **axum** for HTTP; **sqlx** with runtime-checked queries, so the build
  needs no database; **utoipa** generates the OpenAPI documents from the
  handlers; **rmcp** (the official Rust MCP SDK) with **schemars** for MCP.
- **A service layer (`service/`)** between HTTP and the database. Handlers
  only translate HTTP and MCP tools only MCP, so validation, alias
  resolution and defaults are the same in every interface.
- **Only the series store and attachment store modules** touch
  `series_point` and attachment files (ADR 0002, ADR 0003). A test scans
  the sources and fails otherwise.

### Two ports, one process

| Port | Paths | Auth | Contents |
|---|---|---|---|
| machine (8080) | `/api/v1`, `/mcp` | API token | read, tags/annotations (`annotate`), ingestion (`write`) |
| UI (8081) | `/ui/api/v1` | none (auth proxy) | read, tags/annotations and the UI-only operations |

- **UI-only operations are not routed on the machine port at all**, so no
  token can reach them, even with a misconfigured machine ingress (NFR-2).
  The UI port has no ingestion.
- **Tokens** are `trk_` + 32 random bytes; only their SHA-256 is stored.
- **Each port has its own OpenAPI document**, committed under
  `backend/openapi/` for frontend type generation; a test checks they are
  current.

### MCP server

- **Streamable HTTP, stateless, JSON responses** on `/mcp`, behind the same
  token middleware as `/api`. Nothing is kept between requests (NFR-1).
- **Tools follow the token scope:** read tools for every scope, tag and
  annotation tools only for `annotate`, tools that save charts and
  dashboards only for `write` ([ADR 0028](0028-charts-and-dashboards-saved-through-mcp.md)).
  `tools/list` shows only what the token may use. No tools for uploads,
  invalidation or deletion of runs, tokens, aliases or metric definitions.
- **Tool parameters are the REST request types** and results the REST
  response bodies, so a request means the same in both. Service errors
  become tool errors with the REST `status`, `code` and `detail`, so the
  model sees them.
- **`run_chart` collects the chart stream into one result**, because MCP
  has no streamed tool results; very large runs should use REST.
- **rmcp's `Host` check is off unless `TR_MCP_ALLOWED_HOSTS` is set:** the
  bearer token already keeps browsers out, and the public hostname is only
  known at deployment.

### API conventions

- **Idempotent writes with `PUT` on client UUIDs** (FR-3): 201 on create,
  200 for the same content, 409 for other content (FR-6). One transaction
  per request; a rejected request leaves nothing behind.
- **Metric definitions travel with the data:** uploads carry a `metrics`
  map; `ensure_metric` creates missing metrics and never changes one
  ([ADR 0018](0018-metrics-without-versions.md)).
- **Errors are RFC 9457 problem details** with a stable `code`; custom
  SQLSTATEs map to 409 or 422.
- **Strict validation:** `deny_unknown_fields` plus explicit checks (finite
  values, flat scalar parameters, units only on numeric parameters,
  non-decreasing x, value types).
- **Attachments** are streamed to a temp file and hashed, then hard-linked
  into place under an advisory lock on the attachment id before the row is
  written. Downloads always send `Content-Disposition: attachment`,
  `nosniff` and `CSP: sandbox`.

### Operation

- **Migrations stay with `db/migrate.sh`** ([ADR 0006](0006-database-image.md)).
  The build embeds the list of migrations and the server refuses to start
  if the database lacks one.
- **Configuration from environment variables** (listed in
  [backend/README.md](../../backend/README.md)).
- **Stale-run job on every replica** inside `pg_try_advisory_xact_lock`:
  at most one does the work at a time, and none holds state.
- **Long operations stream** (NDJSON with progress, streamed files) instead
  of running as stored jobs (NFR-7). That keeps the backend stateless and
  needs no job table.
- **Distroless runtime image** (`gcr.io/distroless/cc-debian13:nonroot`),
  not `debian:*-slim`: the binary links only libc and libgcc_s (rustls),
  and a full Debian brings packages the server never uses that scanners
  flag. The build stage uses the same Debian release, so glibc matches.

### Tests

- `backend/test.sh` runs fmt, clippy and `cargo test` against the database
  image. **Each integration test gets its own database** from a migrated
  template and serves both ports in-process, so tests run in parallel
  against the real schema, triggers included.

## Consequences

- One binary to deploy, with two Services: the machine port for `/api` and
  `/mcp`, the UI port only behind the frontend and its auth proxy.
- Runtime-checked queries are not verified at compile time; integration
  tests against the real schema cover them.
- A dropped connection loses a long streamed operation, and the client
  starts it again.
- Changing an endpoint means regenerating the committed OpenAPI documents.
- The DSL is [ADR 0009](0009-derived-metric-dsl-and-analysis.md), analysis
  across runs [ADR 0022](0022-chart-and-dashboard-designer.md).
