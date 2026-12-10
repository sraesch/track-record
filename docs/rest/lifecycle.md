# Invalidating and deleting runs

Marking a run invalid or valid again (FR-9) and hard-deleting it (FR-10).
Every endpoint on this page needs a token with scope **`delete`**; no other
scope allows them ([conventions](conventions.md#token-scopes),
[ADR 0029](../adr/0029-run-invalidation-and-deletion-with-api-tokens.md)).
The web UI offers the same operations on the page of a run (see
[Mark a run invalid](../../frontend/src/help/content/en/runs/run.md#mark-a-run-invalid)
and [Delete a run](../../frontend/src/help/content/en/runs/run.md#delete-a-run)).
MCP clients with a `delete` token get the tools `invalidate_run`,
`validate_run` and `delete_run`, which take the same fields.

Prefer invalidation: an invalid run stays stored and is left out of analysis
unless asked for (`validity=invalid` or `all` in the [run list](runs.md#list-runs)).
Deletion cannot be undone.

## Invalidate a run

```http
POST /api/v1/runs/{run_id}/invalidate
```

| Field | Type | Meaning |
|---|---|---|
| `reason` | string | Why the run is invalid; must not be empty |

```bash
curl -s -X POST "$TR_URL/api/v1/runs/$RUN_ID/invalidate" \
  -H "Authorization: Bearer $TR_TOKEN" -H "Content-Type: application/json" \
  -d '{"reason": "wrong build configuration"}'
```

`204` without a body. Invalidating an invalid run again replaces its reason.

| Status | `code` | When |
|---|---|---|
| `404` | `not_found` | The run does not exist |
| `422` | `validation_failed` | `reason` is empty |

## Mark a run valid again

```http
POST /api/v1/runs/{run_id}/validate
```

No body. `204`, or `404 not_found` if the run does not exist.

## Delete a run

```http
POST /api/v1/runs/{run_id}/delete
```

Hard-deletes the run with all its case executions, samples, measurements,
series, tags, annotations and attachment files. It is gone immediately;
only a backup (NFR-8) brings it back.

| Field | Type | Meaning |
|---|---|---|
| `confirm_run_id` | string | Must repeat `run_id`, to confirm the deletion |

```bash
curl -s -X POST "$TR_URL/api/v1/runs/$RUN_ID/delete" \
  -H "Authorization: Bearer $TR_TOKEN" -H "Content-Type: application/json" \
  -d "{\"confirm_run_id\": \"$RUN_ID\"}"
```

`204` without a body.

| Status | `code` | When |
|---|---|---|
| `400` | `bad_request` | `confirm_run_id` does not match `run_id` |
| `404` | `not_found` | The run does not exist (or was deleted already) |
| `422` | `invalid_request_body` | `confirm_run_id` is missing |
