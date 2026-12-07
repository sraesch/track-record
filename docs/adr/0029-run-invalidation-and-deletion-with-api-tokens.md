# ADR 0029: Run invalidation and deletion with API tokens

**Status:** proposed · **Date:** 2026-12-07

## Context

Marking runs invalid and valid again (FR-9) and hard-deleting them (FR-10) were possible only in
the web UI (NFR-2): no token on `/api` or `/mcp` could reach them. Scripts and agents that clean
up test uploads or failed runs therefore needed a person to click through the UI. The goal is to
do the same through the machine REST API and MCP.

What has to stay: results are never changed in place (FR-6) and nothing is deleted automatically
(FR-8); deletion stays immediate, irreversible and confirmed by repeating the run id (FR-10). The
app has no user identity (NFR-2), so a token is the only thing that grants the right.

Options for the scope:

- **`write`:** no new scope. But every harness holds a `write` token, and a harness bug or a
  leaked CI secret could then delete stored results.
- **A new `delete` scope:** the right is granted only on purpose, to a token made for it. A new
  value in the database enum, on the token page and in the access rules.

## Decision

- **A new token scope `delete` allows invalidating, validating and hard-deleting runs**, through
  REST and MCP. Like `annotate` and `write`, it includes `read` and no other scope, and no other
  scope includes it. Chosen by the project owner, so that ingestion and annotation tokens can
  never remove results.
- **One scope for invalidation and deletion.** Both decide whether a run counts; a separate
  scope for invalidation alone was not asked for.
- **The machine port routes the same endpoints as the UI port** (`POST /runs/{run_id}/invalidate`,
  `/validate`, `/delete`), with the same request bodies and the same service
  (`service::lifecycle`). Deletion still needs `confirm_run_id`, also in the MCP tool
  `delete_run`, so a slip of a script or an agent cannot delete a run by its id alone.
- **MCP tools `invalidate_run`, `validate_run` and `delete_run`** are listed only for `delete`
  tokens; `delete_run` is marked destructive. Replaces "invalidation and deletion only in the
  web UI" of NFR-2 and [ADR 0028](0028-charts-and-dashboards-saved-through-mcp.md).

## Consequences

- Anyone holding a `delete` token can destroy any run, and nothing records which token did it.
  Backups (NFR-8) are the only way back; the token should be given out sparingly.
- An agent holding a `delete` token can delete runs on its own judgement; the confirmation only
  guards against mistakes, not against intent.
- Tokens, aliases and metric definitions stay UI-only.
