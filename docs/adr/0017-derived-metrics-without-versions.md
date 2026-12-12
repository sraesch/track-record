# ADR 0017: Derived metrics without versions

**Status:** proposed · **Date:** 2026-11-22

## Context

Derived metrics were versioned like the other definitions (FR-7,
[ADR 0004](0004-database-schema.md)): every save added an immutable
version, and a version pinned the exact versions of the derived metrics it
used ([ADR 0009](0009-derived-metric-dsl-and-analysis.md)).

Versions of suites, scenarios and metrics exist because results refer to
them. Nothing refers to a derived metric version: derived metrics are
evaluated at query time (FR-17), and an analysis always used the latest
version. What the versions added:

- A changed expression did not reach the metrics built on it until each of
  them was saved again, and the UI had to mark such outdated pins.
- A version history, a version selector and "new version" instead of
  "edit" in UI, API and MCP.

## Decision

- **One definition per derived metric, which can be changed.** No
  versions; FR-7 and FR-17 changed accordingly.
- **A change applies everywhere from then on**, historical runs and the
  derived metrics built on it included: `derived.<name>` always means the
  current definition.
- **Renaming rewrites `derived.<old>`** in the expressions that use it, in
  the same transaction, so they keep working. Only those references
  change.
- **Deleting is rejected while other derived metrics use it** (409,
  `derived_metric_in_use`). Deleting removes a definition, not data (FR-8).
- **Saving checks the metrics built on the saved one:** a change is
  rejected if a dependent metric is valid now and would not be afterwards.
  One already invalid for another reason does not block it.
- **Database functions** `save_derived_metric()` (rejects cycles, `TR007`),
  `rename_derived_metric()` and `delete_derived_metric()` take one lock
  against other saves, so two saves cannot close a cycle together.
  `derived_metric_dependency` records which derived metrics an expression
  uses.
- **Upgrade:** the latest version of each derived metric became its
  definition; the migration stops if latest versions use each other in a
  circle, which pinned versions allowed.
- **Saving, renaming and deleting only on the UI port**; MCP stays
  read-only for derived metrics.

## Consequences

- A view URL with `derived.<name>` shows other numbers after the metric
  changed (FR-21 reproduces the view, not the definition it had). To keep
  old numbers comparable, save the change under a new name or put the
  expression into the view.
- No history and no undo; the last save wins if two people edit the same
  metric, and there is no user identity to attribute changes to.
- A change can alter the meaning of dependent metrics without making them
  invalid (e.g. a unitless number next to a metric whose unit changed); the
  editor names the metrics a change reaches, but only checks validity.
- The check and the save are not one transaction: two concurrent changes
  can leave a metric that no longer fits one it uses. Evaluation checks
  units again per sample; cycles are ruled out by the database.
- Renaming or deleting breaks view URLs and ad-hoc expressions that use the
  name; only saved derived metrics are rewritten.
- Less code and a simpler UI: no pinning, no version history.
