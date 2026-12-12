# ADR 0027: Preview of a node on demand

**Status:** proposed · **Date:** 2026-12-05

## Context

The chart editor previews the selected node (FR-23, [ADR 0022](0022-chart-and-dashboard-designer.md)).
Until now a preview was partial: each source read only the latest run of its filter, and the
whole output of the node came back in one `result` event. A preview therefore showed a handful of
frames (9 for a typical source, where the chart page reads 299), which hides what a node does
across runs: grouping by run, select latest, sorting.

A preview over all runs can return far more than the browser should hold or draw: thousands of
frames with their attributes and a series of up to ~10k points each ([ADR 0002](0002-series-storage.md)).
The backend is stateless (NFR-1) and has no result cache (the cache strategy is still open), so
the server cannot keep an evaluated tree between requests. Long runs stream their progress
(NFR-7).

Options for loading:

- **Whole result once:** one run, the client keeps the tree and only draws what is in view. One
  evaluation, but the full result travels and sits in the browser, which is what fails at scale.
- **Skeleton, points on open:** one run returns the tree without points, a page of children per
  level; a frame's points and further pages are their own requests. Points, the bulk of the data,
  travel only when shown. Every request evaluates the chart again up to the node.
- **Slice per open node:** every opened node is its own request. The smallest answers, but more
  evaluations than the skeleton for the same view.

Options for drawing: our own fixed-height rows (no dependency), or `@tanstack/react-virtual`,
which also measures rows of different heights.

## Decision

- **A preview reads all runs.** The editor no longer sends `preview`; the request field stays for
  other clients.
- **Levels and points on demand.** A run with `until` takes a `view`: the path of groups to a
  level, a page of its children (`offset`, `limit`), or the points of one frame of it. The answer
  is a `level` or `points` event instead of `result`. A level gives each group its key and counts
  and each frame its attributes and number of points, never points. The first page of a level
  carries the first page of its first group's level, down the tree, so the preview opens with one
  request.
- **Shared attributes are computed by the server.** Attributes that every frame below a level has
  with one value are sent once with the level, and each frame sends only the rest. The client
  sees one page, so it cannot compute them itself.
- **A fingerprint instead of server state.** Every answer carries a hash of the evaluated tree
  (its groups, attributes and values). A follow-up request names the fingerprint of the level it
  extends; if the data changed in between (a new or invalidated run, a changed alias or derived
  metric), the server answers `409 preview_changed` and the client loads the preview again. No
  request depends on another one having happened on the same server.
- **`@tanstack/react-virtual` draws the tree.** Only the rows in view are rendered, and only the
  pages those rows show are requested. It comes from the TanStack family the app already uses for
  fetching ([ADR 0012](0012-frontend-data-access.md)).

## Consequences

- Each opened page or frame evaluates the chart again over all runs: on a large chart every
  click costs a full evaluation. A visualization node still returns its whole, downsampled result
  in one `result` event.
- A preview over all runs can run into the point budget of a run (`TR_CHART_MAX_POINTS`), where
  the partial preview did not; it then shows the error of the run.
- A level shows counts for the whole level from the first request, so the scroll bar has its full
  length before the rows are loaded.
- A new frontend dependency, imported only by the preview tree.

## When to revisit

When opening a page of the preview takes more than a few seconds on real charts, or once a result
cache is decided: a cached evaluation would let follow-up requests skip the evaluation.
