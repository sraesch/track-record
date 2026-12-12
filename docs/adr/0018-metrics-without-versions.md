# ADR 0018: Metrics without versions

**Status:** proposed · **Date:** 2026-11-22

## Context

Uploaded metrics were versioned (FR-7, [ADR 0004](0004-database-schema.md)):
every upload carried the definition of its metrics (unit, value type,
direction, description), a different definition became a new immutable
version, and results referred to the version they were uploaded with.

That kept the unit of every stored value, but made metrics unlike derived
metrics, which have one editable definition
([ADR 0017](0017-derived-metrics-without-versions.md)):

- A metric could only be changed by changing the harness; a typo in a
  description or a wrong direction needed a new upload.
- One metric could have several units at once. Analysis converted per
  sample, and the UI showed a version history and "load_time v2" columns.
- A metric could not be renamed or removed.

## Decision

- **One definition per metric, changed in the web UI.** No versions; FR-7
  changed accordingly. Suites, scenarios and aliases stay versioned.
- **Results refer to the metric**, so a change applies to all of them.
  Stored values are never rewritten (FR-6): after a unit change they are
  **read in the new unit** (1500 ms becomes 1500 s). The editor warns; it
  is the user's call.
- **Uploads create metrics but never change them.** For an existing metric,
  the direction and description of an upload are ignored, so an upload
  cannot undo an edit, and another unit or value type is rejected (409,
  `metric_definition_conflict`): accepting it would store values under the
  wrong unit, and changing the metric would reinterpret all older values
  without anyone deciding it.
- **A unit change is rejected if it breaks a derived metric** that uses the
  metric, directly or indirectly (422, `breaks_derived_metrics`).
- **Renaming keeps the results** and rewrites the derived metrics that
  refer to the metric (`load_time`, `series.load_time`) in the same
  transaction. A name that another metric has is rejected; metrics are not
  merged.
- **Deleting only a metric without results and without derived metrics
  using it** (409, `metric_in_use`), e.g. one created by mistake or whose
  runs were deleted.
- **Database functions:** uploads call `ensure_metric()`; the web UI calls
  `save_metric()`, `rename_metric()` and `delete_metric()`, which take the
  lock of derived metric saves, so the expressions that use a metric cannot
  change in between. Which derived metrics use a metric is read from their
  expressions, not recorded.
- **Upgrade:** the latest version of each metric became its definition and
  took the results of all versions; older values with another unit are read
  in the latest unit. The migration stops if a sample has values of two
  versions of one metric.
- **Changing, renaming and deleting only on the UI port**; MCP stays
  read-only for metrics.

## Consequences

- **The unit of a stored value is no longer recorded with it.** A unit
  change silently changes what historical values mean, with no history and
  no undo. If the harness starts measuring in another unit, either it uses
  a new metric name or the old values are accepted as wrong. Chosen
  deliberately for simplicity; versions were what prevented it.
- After a harness switches units, its uploads are rejected until the metric
  is changed in the UI (or the other way round); late uploads or imports
  with the old unit are rejected too.
- An upload under the old name after a rename creates a new metric.
- A view URL shows other numbers after the metric changed and stops working
  after a rename (FR-21 reproduces the view, not the definitions).
- The last save wins if two people edit the same metric.
- Renaming rewrites saved derived metrics (and, since
  [ADR 0022](0022-chart-and-dashboard-designer.md), saved charts and
  dashboards) only; ad-hoc expressions in URLs keep the old name.
- Less code and a simpler UI: no version history, one unit per metric in
  every analysis.
