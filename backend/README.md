# Backend

Rust service that ingests benchmark results and serves them over a REST
API and an MCP server. Design decisions are in
[ADR 0008](../docs/adr/0008-backend-service.md).

## Layout

```
backend/
  Cargo.toml            Workspace
  crates/core/          track-record-core: pure domain logic: units, statistics,
                        series operations, derived metric DSL (ADR 0009)
  crates/server/        track-record-server: HTTP, database, attachments, jobs
    src/api/            Handlers and the two routers
    src/service/        Service layer shared by all interfaces
    src/mcp/            MCP server and tools (/mcp on the machine port)
    src/series_store.rs The only code touching series points
    src/attachment_store.rs  The only code touching attachment files
    tests/              Integration tests (one database per test)
  openapi/              Generated OpenAPI documents (machine.json, ui.json)
  Dockerfile            Server image (build context: repository root)
  test.sh               fmt, clippy and all tests against a throwaway database
```

## Running the tests

Needs Docker and a Rust toolchain:

```bash
backend/test.sh
```

The script starts the `track-record-db` image (built from `db/`) on a random
port, then runs `cargo fmt --check`, `cargo clippy` and `cargo test`.
Arguments after `--` go to `cargo test`, e.g. `backend/test.sh -- ingest`.
Plain `cargo test` without a database runs only the unit tests.

## Running the server

Start a database with the schema (see [db/README.md](../db/README.md)), then:

```bash
DATABASE_URL=postgres://postgres:secret@localhost:5432/track_record \
TR_ATTACHMENT_ROOT=/tmp/track-record-attachments \
cargo run -p track-record-server -- serve
```

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | required | PostgreSQL URL |
| `TR_ATTACHMENT_ROOT` | required | Root of the shared attachment volume |
| `TR_MACHINE_ADDR` | `0.0.0.0:8080` | Machine port: `/api`, `/mcp` with API tokens |
| `TR_UI_ADDR` | `0.0.0.0:8081` | UI port: `/ui/api` behind the auth proxy, no tokens |
| `TR_STALE_RUN_TIMEOUT` | `1h` | Running runs without uploads for this long are aborted (FR-2) |
| `TR_STALE_RUN_CHECK_INTERVAL` | `1m` | How often to check |
| `TR_MAX_BODY_BYTES` | 256 MiB | Maximum JSON request body |
| `TR_DATABASE_MAX_CONNECTIONS` | `16` | Pool size |
| `TR_MCP_ALLOWED_HOSTS` | empty | Comma-separated `Host` values accepted on `/mcp` (`host` or `host:port`); empty disables the check |
| `TR_CHART_MAX_POINTS` | `10000000` | Points one run of a chart may hold in memory, over all its sources; the attributes of each frame count as points too (ADR 0022) |
| `RUST_LOG` | `info` | Log filter; logs are JSON |

The server does not migrate the database. It refuses to start if a migration
is missing; apply migrations with `db/migrate.sh` or the `track-record-migrate`
job first.

The image:

```bash
docker build --file backend/Dockerfile --tag track-record-server .
```

For `linux/amd64` and `linux/arm64`, as CI publishes it
(`ghcr.io/<owner>/track-record-server`, see
[ADR 0014](../docs/adr/0014-server-and-frontend-images.md)), the build stage
cross-compiles on the build machine's platform:

```bash
docker buildx build --platform linux/amd64,linux/arm64 --file backend/Dockerfile .
```

## API

The machine API (`/api/v1`) is documented for its users in
[docs/rest/](../docs/rest/README.md).

Each port serves its own OpenAPI document: `/api/openapi.json` (machine)
and `/ui/api/openapi.json` (UI). Both are also committed in `openapi/`. After
changing an endpoint, regenerate them (a test fails otherwise):

```bash
cargo run -p track-record-server -- openapi machine > backend/openapi/machine.json
cargo run -p track-record-server -- openapi ui > backend/openapi/ui.json
```

Ingestion on the machine port needs a `write` token, created on the UI port
(`POST /ui/api/v1/tokens`). An upload looks like this:

1. `PUT /api/v1/runs/{run_id}` creates the run. It starts as `running`.
2. `PUT /api/v1/runs/{run_id}/case-executions/{id}` adds a case execution,
   optionally with its samples and series.
3. `PUT .../samples/{id}` and `PUT .../samples/{id}/series/{id}` add samples
   and series incrementally.
4. `PUT /api/v1/runs/{run_id}/attachments/{id}?file_name=...` uploads an
   attachment as the raw body, with optional metadata in
   `X-Attachment-Metadata` (a JSON object, ADR 0030).
5. `POST /api/v1/runs/{run_id}/close` sets `completed` or `failed`.

All ids are client-generated UUIDs. The first write returns 201. Repeating it
with the same content returns 200. Sending other content under the same id
returns 409. Errors are `application/problem+json` with a stable `code`.

Every upload that uses metrics carries their definition (`metrics`: name →
unit, value type, direction, description). It creates the metrics that do
not exist yet and never changes one
([ADR 0018](../docs/adr/0018-metrics-without-versions.md)): for an existing
metric, direction and description are ignored, and another unit or value
type is rejected with 409 `metric_definition_conflict`.

Token management, alias editing, changing, renaming and deleting metrics
and derived metrics, saving derived metrics, and saving, restoring and
deleting charts and dashboards (and reading their history) exist only on
the UI port. Invalidating, validating and hard-deleting runs
(`api/lifecycle.rs`) are routed on both ports, on the machine port only
for tokens of scope `delete`
([ADR 0029](../docs/adr/0029-run-invalidation-and-deletion-with-api-tokens.md),
[docs/rest/lifecycle.md](../docs/rest/lifecycle.md)).

### Metrics

A metric has one definition and no versions; `GET /metrics` lists them with
`has_results` and the derived metrics that use them (`used_by`).

- `PUT /ui/api/v1/metrics/{name}` changes unit, value type, direction and
  description. The change applies to all results of the metric. Stored
  values are not converted: with another unit they are read in that unit,
  and uploads have to send the new unit from then on. A unit that would make
  a derived metric using the metric invalid is rejected with 422
  `breaks_derived_metrics`.
- `POST /ui/api/v1/metrics/{name}/rename` renames a metric and rewrites the
  expressions of the derived metrics that use it (`rewritten`). An upload
  under the old name creates a new metric.
- `DELETE /ui/api/v1/metrics/{name}` deletes a metric without results that
  no derived metric, chart or dashboard uses; otherwise 409 `metric_in_use`.

### Derived metrics

Derived metrics are DSL expressions over the metrics of one sample
([ADR 0009](../docs/adr/0009-derived-metric-dsl-and-analysis.md)), e.g.
`bytes / time`, `max(series.fps)`, `time_to(series.loaded, 90, from=t0)` or
`derived.throughput * 8`:

- `POST /derived-metrics/validate` checks syntax, references and units and
  returns diagnostics with byte offsets. With the `name` of an existing
  derived metric it also checks the derived metrics built on it.
- `PUT /ui/api/v1/derived-metrics/{name}` creates a derived metric (201) or
  changes its definition (200), UI port only. There are no versions
  ([ADR 0017](../docs/adr/0017-derived-metrics-without-versions.md)): a
  change applies to every chart and to the derived metrics built on the
  changed one, and is rejected with 422 if it would make one of them invalid.
- `POST /ui/api/v1/derived-metrics/{name}/rename` renames a derived metric
  and rewrites the expressions of the derived metrics that use it
  (`rewritten`); `DELETE /ui/api/v1/derived-metrics/{name}` deletes one,
  409 `derived_metric_in_use` while derived metrics, charts or dashboards
  use it. UI port only.
- `POST /derived-metrics/evaluate` evaluates an expression or a saved derived
  metric on the samples of one case execution.

### Analysis and charts

Analysis across runs is done with charts
([ADR 0022](../docs/adr/0022-chart-and-dashboard-designer.md)): graphs of
nodes from sources to one visualization. The analysis endpoints of 0.1.0
(`/analysis/*`) are gone; the built-in charts `trends`, `compare` and
`series` return their numbers ([docs/rest/analysis.md](../docs/rest/analysis.md)
maps the old requests to them):

- `POST /charts/run` runs a spec (NDJSON events, or a file with `format`),
  `POST /charts/validate` checks one.
- `GET /charts`, `GET /charts/{id}` and `POST /charts/{id}/run` list, read
  and run saved charts, and the built-in ones by name; `GET /dashboards`
  and `GET /dashboards/{id}` list and read dashboards. Both ports, any
  token scope.
- Saving is UI port only: `POST /charts`, `PUT /charts/{id}` (with the
  `based_on` revision; 409 `chart_changed` on an old one),
  `DELETE /charts/{id}` (409 `chart_in_use` while a dashboard places it),
  `GET /charts/{id}/revisions`, `POST /charts/{id}/restore`, and the same
  for `/dashboards`. A save needs a well-formed spec; other problems are
  reported with the chart.
- Renaming a metric or derived metric saves a new revision of each chart
  and dashboard that uses it (`rewritten_charts`, `rewritten_dashboards`);
  one that a chart or dashboard uses cannot be deleted.

For example, the trend of `load_time` on `main`:

```bash
curl -sN -X POST localhost:8081/ui/api/v1/charts/trends/run \
  -H 'Content-Type: application/json' \
  -d '{"variables": {"metric": "load_time", "unit": "ms", "filter": {"sut_branch": "main"}}}'
```

## MCP

`/mcp` on the machine port is an MCP server (streamable HTTP, stateless, JSON
responses). It authenticates with the same API tokens as `/api`:

- any token gets the read tools: runs and case executions, the catalogue
  (suites, scenarios, test cases, metrics, devices, derived metrics,
  annotations), the derived metric
  `validate_derived_metric` / `evaluate_derived_metric`, and charts and
  dashboards: `list_charts`, `get_chart`, `run_chart` (a saved or built-in
  chart or a spec, the stream collected into one result; analysis runs the
  built-in `trends`, `compare` and `series`), `validate_chart`,
  `list_dashboards`, `get_dashboard`, and `get_chart_spec_reference` (the
  [chart spec](../docs/rest/chart-spec.md) as Markdown, for agents that
  write specs);
- an `annotate` token also gets the tag and annotation tools;
- a `write` token also gets the design tools
  ([ADR 0028](../docs/adr/0028-charts-and-dashboards-saved-through-mcp.md)):
  `create_chart`, `update_chart`, `restore_chart`, `delete_chart`,
  `list_chart_revisions` and the same for dashboards. A change sends the
  whole definition and the revision it is based on (`based_on`), as the
  web UI does;
- a `delete` token also gets `invalidate_run`, `validate_run` and
  `delete_run` (ADR 0029). `delete_run` needs `confirm_run_id` repeating
  `run_id`, as in the REST API and the web UI.

`annotate`, `write` and `delete` include the read tools but not each
other's. There are no upload tools and none that change tokens, aliases
or metric definitions. Tool parameters are the
REST request bodies, and results are the REST response bodies; `run_chart`
joins the bodies of `POST /charts/run` and `POST /charts/{chart_id}/run`
(`chart_id` or `spec`) without `format`. To connect a
client, e.g. Claude Code:

```bash
claude mcp add --transport http track-record http://localhost:8080/mcp --header "Authorization: Bearer trk_..."
```
