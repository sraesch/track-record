# ADR 0028: Charts and dashboards saved through MCP

**Status:** proposed · **Date:** 2026-12-06

## Context

Charts and dashboards (FR-22 to FR-27, [ADR 0022](0022-chart-and-dashboard-designer.md)) could
only be saved, restored and deleted in the web UI (NFR-2). With a token, the machine API and MCP
could list, read, check and run them, but not change them. An AI agent could therefore write and
test a spec through MCP (`validate_chart`, `run_chart`) but not save it: a person had to copy it
into the chart editor. The goal is that an agent can create and edit charts and dashboards
completely through MCP.

What has to stay: no user identity in the app (NFR-2), saves that name the revision they are
based on (`TR011`), a history that only grows (FR-26), built-in charts that never change (FR-27),
and no token that can invalidate or delete runs or change metric definitions.

Options for the token scope that may save:

- **`write`:** the existing scope for changing stored content (ingestion). No new scope, and
  `read` and `annotate` tokens, which MCP clients already hold, gain nothing. A harness token can
  also change charts.
- **`annotate`:** the scope MCP clients already use. Every existing annotate token would gain
  write access to shared charts without anyone deciding so.
- **A new `design` scope:** the narrowest grant, but a new scope in the database, the token page
  and the access rules.

Options for the interface: MCP tools only, or also `POST`/`PUT`/`DELETE` routes for charts and
dashboards on the machine port.

## Decision

- **Tokens with scope `write` can create, change, restore and delete charts and dashboards
  through MCP**, and read their revisions. The scope was chosen by the project owner; it keeps
  `read` and `annotate` tokens as they are. Replaces "saving, restoring and deleting only to the
  web UI" of ADR 0022.
- **Only MCP, not the machine REST API.** The request is about agents; the machine port keeps
  no routes that save charts or dashboards. The tools call the same services as the UI port
  (`service::charts::saved`, `service::dashboards`), so the revision checks, the rules for
  built-in charts and the lock order are the same.
- **A save sends the whole definition and the revision it is based on**, as the UI does; there
  are no patch tools. An agent reads the chart, changes it and saves it, and a stale save fails
  with `chart_changed` or `dashboard_changed`.
- **The chart spec reference is a read tool** (`get_chart_spec_reference`, the text of
  [docs/rest/chart-spec.md](../rest/chart-spec.md) built into the server), so an agent can write a
  spec without access to the repository.

## Consequences

- An agent with a `write` token can delete any chart or dashboard that no dashboard places,
  and nothing records who did it: there is no user identity. Revisions keep earlier definitions,
  but a delete removes them with the chart.
- A harness token, which needs `write` for uploads, can also change charts and dashboards.
- The server binary carries the chart spec reference; changing `docs/rest/chart-spec.md` changes
  what the tool returns, and the backend image build copies the file.
- Invalidation and deletion of runs, tokens, aliases and metric definitions stay UI-only.
