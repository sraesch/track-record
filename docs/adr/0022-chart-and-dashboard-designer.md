# ADR 0022: Chart and dashboard designer

**Status:** proposed · **Date:** 2026-11-27 · partial previews superseded by [ADR 0027](0027-preview-of-a-node-on-demand.md) · saving only in the web UI superseded by [ADR 0028](0028-charts-and-dashboards-saved-through-mcp.md)

## Context

Analysis was a fixed set of views (aggregates, trend, comparison, series
overlay and bands, export), each with its own view spec and endpoint
([ADR 0009](0009-derived-metric-dsl-and-analysis.md)). Their pages were not
built yet. The views could not answer:

- a metric over a case parameter, one line per device (FR-15);
- one metric against another, per sample;
- one score per run across all cases, e.g. the geometric mean of the ratios
  to a reference release;
- many trends on one page.

A concept for a designer answers them in two steps: a graph of operations
prepares the data, a visualization shows it. It was reviewed on 2026-11-27
([issue 23](https://github.com/sraesch/track-record/issues/23)); the
decisions are requirements FR-22 to FR-27 and changes to FR-7, FR-11,
FR-12a, FR-16 to FR-21 and NFR-2.

Options decided in that review:

- **Editor: a list of steps** (the review's recommendation) or **a node
  graph**. A graph can branch and meet again (a reference run, one metric
  against another), at the cost of an editor that draws a graph.
- **Data rules** (never pool samples of different runs, never mix scenario
  versions in a trend, always show no value): **make breaking them
  impossible** (the review's recommendation), which keeps every chart
  within them but limits what an own chart can do, or **hold them in the
  built-in charts only**.

The format of a spec, every node and setting, evaluation and the built-in
charts are in the [chart spec](../rest/chart-spec.md).

## Decision

- **A chart is one node graph that ends in one visualization; a dashboard
  arranges charts.** A graph can branch and meet again, which a list of
  steps cannot.
- **The smallest unit of data is one series of one sample**, a frame of
  points; a scalar is a frame with one point. Frames carry the attributes
  of the domain model and nest in groups. One model serves scalars, series
  and every chart type, and points keep the attributes of what they came
  from, so any attribute can become an axis.
- **A fixed set of nodes and functions, plus DSL expressions** for derived
  attributes and for combining matched frames. No loops, no code, so a
  graph is as safe to evaluate as a derived metric (FR-17a). Metric
  expressions stay within one sample (FR-17); attributes are a second kind
  of name that only derive and combine expressions accept.
- **Results of different runs are related by matching branches** and
  combining them with free math (FR-13, FR-16). Resampling is a node of its
  own and never implicit.
- **The data rules hold in the built-in charts only.** Own charts may break
  them, and nothing marks it. The built-in charts keep them by
  construction, and tests hold them to the numbers of the removed analysis
  endpoints, kept as fixtures.
- **Built-in charts replace the fixed views.** `trends`, `compare` and
  `series` are specs that ship with the server, can be duplicated but not
  changed. They replaced the Compare, Trends and Series pages, the
  `/analysis/*` endpoints and the MCP tools `aggregates`, `trend` and
  `compare` ([#37](https://github.com/sraesch/track-record/issues/37)), a
  breaking change of the machine API after 0.1.0.
- **Variables replace values, never structure**, and their values live in
  the URL (FR-21). A dashboard passes its variables to its charts.
- **A versioned JSON spec** (`format: 1`). A save needs a well-formed spec
  only, since a later change to a metric can make a chart invalid anyway;
  a run needs a valid one. Problems are reported per node and setting.
- **Charts run on the server.** What nodes compute is pure code in
  `track-record-core`; only sources read data, all in one read-only
  `REPEATABLE READ` snapshot, so data uploaded or invalidated during a run
  cannot slip past its filters. The result streams as NDJSON with progress
  (NFR-7) and arrives in one piece, since most nodes need all their input.
  No cache, nothing kept between requests (NFR-1, NFR-5).
- **A point budget bounds the memory of a run** (attributes counted), and
  a run over it fails and says how to stay below it (narrow the filter, or
  reduce series in the metric expression).
- **Axis units are converted by the server**, so the picture, the export
  and `run_chart` show the same numbers.
- **Previews** run a graph up to a node on the latest run of each source,
  marked partial (FR-23). Replaced by a preview on all runs that loads on
  demand ([ADR 0027](0027-preview-of-a-node-on-demand.md)).
- **Saved charts and dashboards keep a history.** Every save adds a
  revision, restoring saves an old one again. Metrics and derived metrics
  have none ([ADR 0017](0017-derived-metrics-without-versions.md),
  [ADR 0018](0018-metrics-without-versions.md)) because other definitions
  pinned their versions, which kept changes from reaching them; nothing
  refers to a chart revision, and a graph is far more work to rebuild than
  an expression while everyone with access can change it.
- **A save names the revision it is based on** and is rejected otherwise
  (409, `chart_changed`): with no user identity, the last save would
  silently win.
- **Renames of metrics follow into charts and dashboards** as new
  revisions; deleting a metric that one uses is blocked. Writes go through
  database functions (`save_chart()`, `delete_chart()` and the same for
  dashboards), and `dashboard_chart` keeps a placed chart from being
  deleted.
- **Running, checking and listing are open to every token scope and MCP;
  saving, restoring and deleting only to the web UI** (NFR-2). Superseded by
  [ADR 0028](0028-charts-and-dashboards-saved-through-mcp.md): MCP with a
  `write` token saves, restores and deletes too.
- The editor is [ADR 0024](0024-node-graph-editor.md), the dashboard grid
  [ADR 0023](0023-dashboard-grid.md).

## Consequences

- An own chart can pool runs, mix scenario versions or hide no values, and
  nothing in the app or in `run_chart` says so. Only the numbers of the
  built-in charts are protected by the rules.
- The result of a run arrives in one piece; the old comparison sent its
  rows as they were computed.
- Charts over raw series of whole runs do not fit the point budget; they
  have to reduce in the metric expression. A scalar source fits about
  55,000 samples at the default budget, well below the 2,000,000 a source
  may select. Raising `TR_CHART_MAX_POINTS` needs memory on the server.
- A saved chart can stop working when a metric changes: renames are
  followed, deletes are blocked, other changes are reported by the chart.
- A URL shows the current definition, not the one a chart had when the
  link was made; the history shows what changed.
- Variables cannot change the shape of a graph, so a built-in chart with an
  optional part (the reference of a trend) keeps it and lets it yield no
  value.
- The expression editor's tokenizer has to know attribute names
  ([ADR 0016](0016-expression-editor.md)).
- An engine, a spec format that has to stay readable for old revisions and
  an editor are far more to build and test than three fixed pages.

## Left for later ADRs

- Evaluating a filter or a reduce while a source loads, which would lift
  the point budget for common cases; a cache of results (NFR-5).
- Attributes from data (e.g. grouping by a reduced value) and mapping text
  attribute values in a derive node.
- Parameters in metric expressions.
- Several inputs to one visualization (layers).
