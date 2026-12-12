# Changelog

All notable changes to track-record are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases use
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Requirement
IDs (`FR-n`, `NFR-n`) refer to [docs/requirements.md](docs/requirements.md).

[frontend/APP_CHANGELOG.md](frontend/APP_CHANGELOG.md) is a shorter version
of this file for the people who use the web UI. Update it with every
change that they can see.

## [Unreleased]

### Added

- Metadata on attachments and attachments on series charts (FR-5, FR-19,
  FR-22, [#68](https://github.com/sraesch/track-record/issues/68)).
  Migration `0016_attachment_metadata.sql` adds `attachment.metadata`, a
  JSON object (`{}` by default) that never changes. `track-record-core::attachment`
  checks it (keys without surrounding white space, an object with `value` or `unit` is
  a quantity `{"value": <number>, "unit": "<unit>"}`, at most 4 KiB) and
  places an attachment of a sample on a series of that sample where its
  metadata has a quantity under the series' x-dimension in a unit that
  converts to the series' x unit
  ([ADR 0030](docs/adr/0030-attachment-metadata.md), proposed).
  `PUT /api/v1/runs/{run_id}/attachments/{id}` takes it in the header
  `X-Attachment-Metadata` (400 `bad_request` if it is not JSON, 422
  `validation_failed` for the rules); a retry compares it as jsonb.
  `AttachmentMeta` has `metadata`, and `SeriesMeta` lists the
  `attachments` that sit on a series with their `x` (`GET /case-executions/{id}`,
  `GET /series/{id}`), on both ports and in MCP. `line` and `scatter` have
  the setting `attachments`; a chart run then returns `attachments`
  (`ChartAttachment`: the attachment and its places on `x` in the axis
  unit) for the samples of its frames and points, read after the sources
  (`service::charts::attachments`), also from the MCP tool `run_chart`.
  The built-in `series` chart sets it. Tests in `tests/attachment_metadata.rs`
  and `tests/mcp.rs`; documented in [docs/rest/ingestion.md](docs/rest/ingestion.md),
  [runs.md](docs/rest/runs.md), [charts.md](docs/rest/charts.md) and the
  [chart spec](docs/rest/chart-spec.md). FR-5 and the glossary describe
  the metadata. In the web UI, the case execution page marks the
  attachments of a sample on its series charts (`SeriesCharts.tsx`), and
  `<ChartView>` marks them on line charts and scatter plots with the
  setting, with a list under the chart (`src/charts/attachments/`:
  markers as an ECharts scatter series that tooltips skip, a card with the
  file, its type and its metadata on hover while the axis tooltip is
  hidden, a click opens the preview; the axis tooltip of the case page and
  of line charts lists the attachments within 2.5 % of the x range of the
  mouse; `EChart` passes `click`, `mouseover` and `mouseout`, and gives the
  tooltip the class `tr-chart-tooltip`). The list of attachments and
  the preview show the metadata (`src/attachments/metadata.ts`). The
  editor has **Show attachments** under Marks. Help: "What a file can
  carry" and "Attachments on a chart" in `runs/attachments.md`, the line,
  scatter, series and case execution pages. The seed uploads three
  screenshots with time codes to a sample of the baseline run.
- Token scope `delete` for invalidating, validating and hard-deleting runs
  through the machine API and MCP (FR-9, FR-10, NFR-2,
  [ADR 0029](docs/adr/0029-run-invalidation-and-deletion-with-api-tokens.md),
  accepted).
  Migration `0015_token_scope_delete.sql` adds it to `token_scope`; like
  `annotate` and `write` it includes `read` and no other scope. The machine
  port routes `POST /api/v1/runs/{run_id}/invalidate`, `/validate` and
  `/delete` (the handlers moved from `api/ui.rs` to `api/lifecycle.rs`, tag
  `lifecycle`, served on both ports), and MCP lists `invalidate_run`,
  `validate_run` and `delete_run` for `delete` tokens. Deletion still needs
  `confirm_run_id`. Tests in `tests/access.rs`, `tests/mcp.rs` and
  `tests/lifecycle.rs` (a delete on the machine port removes the run's
  attachment files and rows and keeps those of other runs). Documented in
  [docs/rest/lifecycle.md](docs/rest/lifecycle.md) and in the MCP and
  UI-only sections of [backend/README.md](backend/README.md); the token page offers the
  new scope (`tokens.css` keeps the radio circles round when a scope's
  longer description wraps).
- Relative run selection in the run filter (FR-11,
  [#25](https://github.com/sraesch/track-record/issues/25)):
  `started_within_days`, `latest_runs`, `since_tag` and `since_sut_tag`, so
  a saved view can follow new runs. They work in `GET /runs` on both ports,
  in the MCP tool `list_runs` and in every chart source. A marked run is
  looked up among all runs, the earliest one counts, and a tag that no run
  has is a `422 validation_failed`.
- Database tables for saved charts and dashboards with their history
  (FR-26, [#31](https://github.com/sraesch/track-record/issues/31)):
  every save adds a revision and is rejected if it is based on one that is
  no longer the latest (`TR011`). Revisions never change, and restoring
  saves an old one as a new revision. A chart that the current revision of
  a dashboard places cannot be deleted (`TR012`). The web UI and the API
  follow with [#32](https://github.com/sraesch/track-record/issues/32).
- The chart spec and its checks (FR-22, FR-25,
  [#27](https://github.com/sraesch/track-record/issues/27), ADR 0022):
  the frame model (frames with columns, units, attributes, groups and no
  value per column), the JSON spec in format 1 with the settings of every
  node and visualization, and the checks on it, as pure code in
  `track-record-core::chart`. Well-formed means unique ids, inputs that
  exist and fit, no cycle, exactly one visualization at the end and at
  most 100 nodes and 8 sources; valid adds group levels, columns with
  units, attributes, roles, axis units and value ranges per node, and the
  types of variables. A match whose input still has the groups of an
  earlier match is rejected. The reference is
  [docs/rest/chart-spec.md](docs/rest/chart-spec.md).
- The source and structural nodes of charts (FR-22,
  [#28](https://github.com/sraesch/track-record/issues/28)): a source loads
  one frame per sample with every attribute of the sample (aliases applied,
  invalid runs and warmup samples left out unless asked for, superseded
  case executions never used, samples without an input counted as
  excluded), and `filter`, `derive`, `group`, `flatten`, `sort`,
  `select_latest` and `concatenate` arrange the frames. Derive expressions
  compute with attributes such as `param.width`. One run of a chart may
  load at most `TR_CHART_MAX_POINTS` points (10 million by default), the
  attributes of each frame counting as points too (about 180 for the frame
  of one sample). An empty text (or one of spaces) in the run filter
  of a source is a problem, not a filter ([#52](https://github.com/sraesch/track-record/issues/52)). The
  endpoints that run charts follow with
  [#30](https://github.com/sraesch/track-record/issues/30).
- The chart nodes that compute values (FR-22, FR-12, FR-12a, FR-13,
  FR-19, [#29](https://github.com/sraesch/track-record/issues/29)):
  `reduce` and `combine` with the statistics of the analysis (also `sum`,
  `geomean`, `first` and `last`), `resample` onto a common grid, `match`
  of frames with the same key (a group or a `select_latest` inside a
  match keeps its inputs apart, [#52](https://github.com/sraesch/track-record/issues/52)), and `combine` expressions such as
  `a.mean / b.mean` with units checked and inferred, also when a chart is
  validated. No value is counted, never computed with.
- Endpoints that run and check charts (FR-20, FR-22, FR-23,
  [#30](https://github.com/sraesch/track-record/issues/30)):
  `POST /charts/run` and `POST /charts/validate` on the machine port (any
  token scope) and the UI port. A run streams NDJSON (`start`, `progress`,
  one `result` with the tree that reaches the visualization and
  `excluded` per source, then `done` or `error`). With `format` it returns
  that data as CSV, NDJSON or Parquet instead. `until` stops at a node,
  `preview` reads only the latest run of each source, and `max_points`
  downsamples lines. All sources of a run are read from one snapshot, so
  data uploaded or invalidated during the run does not change what it
  sees. `TR_CHART_MAX_POINTS` now limits each run. Validation answers with
  the problems per node and setting, with positions inside expressions,
  and the columns, attributes and group levels of each node. See
  `docs/rest/charts.md`.
- Saved charts and dashboards in the API (FR-26, FR-27, NFR-2,
  [#32](https://github.com/sraesch/track-record/issues/32)):
  `GET /charts`, `GET /charts/{id}`, `POST /charts/{id}/run`,
  `GET /dashboards` and `GET /dashboards/{id}` on the machine port (any
  token scope) and the UI port, and the MCP tools `list_charts`,
  `get_chart`, `run_chart` (a saved chart or a spec), `validate_chart`,
  `list_dashboards` and `get_dashboard`. Saving, restoring and deleting
  exist only on the UI port, with the history of each chart and
  dashboard (`GET /charts/{id}/revisions`, `POST /charts/{id}/restore`
  and the same for `/dashboards`). A save needs a well-formed spec
  (`422 malformed_chart`); other problems are reported with the chart
  (`valid`, `problems`) and do not block it. A save on an old revision is
  `409 chart_changed` (`dashboard_changed`), deleting a chart that a
  dashboard places is `409 chart_in_use`. A dashboard reports how its
  placements fit their charts in `problems`. Renaming a metric or derived
  metric saves a new revision of each chart and dashboard that uses it
  (`rewritten_charts`, `rewritten_dashboards`), one that a chart or
  dashboard uses cannot be deleted, and the metric and derived metric
  lists name them (`used_by_charts`, `used_by_dashboards`).
  See `docs/rest/charts.md`.
- Axis units of charts (FR-13, FR-24,
  [#34](https://github.com/sraesch/track-record/issues/34)): a chart run
  returns the values of each axis of its visualization in one unit, the
  unit set in `axes` or else the first one found, in the result and in the
  export. Bands, error bars and `compare` follow their axis.
- Drawing chart results in the web UI (FR-12a, FR-13, FR-16, FR-18,
  FR-24, [#34](https://github.com/sraesch/track-record/issues/34)):
  `<ChartView>` (`frontend/src/charts/render/`) draws a result with the
  visualization of its spec, variables bound. Group levels become panels
  and colors, and panels share their ranges. Line (gaps for no value,
  bands, marks where an attribute changes), scatter, bar (error bars),
  box and heatmap have one pure option builder each; the table (pivot
  with `across`, marks where an attribute differs from the matched
  partner) and single values (difference to `compare`) are components.
  Tooltips and tables show `n` and `n_no_value`, and a value computed
  against no value is "not computable". Categories in different units
  stay apart (10 MB and 10 kB are two categories).
- Chart and dashboard pages in the web UI (FR-21, FR-25, FR-26, NFR-7,
  [#35](https://github.com/sraesch/track-record/issues/35)): `/charts`
  lists, creates, duplicates and deletes charts; `/charts/:id` runs one
  with the values of its variables in the URL (`?v.<name>=`), shows the
  progress of the run, says why a chart cannot run, exports its data as
  CSV, JSON or Parquet and restores earlier revisions.
  `/dashboards` and `/dashboards/:id` place charts on a grid, pass the
  dashboard's variables to them and edit placements by drag and drop or
  with fields ([ADR 0023](docs/adr/0023-dashboard-grid.md),
  react-grid-layout).
- Built-in charts `trends`, `compare` and `series` (FR-16, FR-18, FR-19,
  FR-27, [#36](https://github.com/sraesch/track-record/issues/36)): specs
  that ship with the server (`track-record-core::chart::builtin`), listed
  first by `GET /charts` with `builtin` instead of `id`, read and run by
  name (`/charts/trends`, `/charts/trends/run`, MCP `get_chart` and
  `run_chart` with `chart_id: "trends"`) and placed on dashboards
  (`{"builtin": "trends"}`). Changing, restoring or deleting one is a
  `409 builtin_chart`, and they have no revisions. They never pool runs,
  keep scenario versions apart and count samples without a value; tests
  hold them to the numbers of the analysis endpoints. Their variables are
  in `docs/rest/charts.md`; both it and `docs/rest/chart-spec.md` say
  that all cases and devices of `trends` are lines of one chart (no
  group level reaches it), not a panel each. In the web UI, `/trends`, `/compare` and
  `/series` show them: lines draw the annotations of their runs as marks
  and list them under the chart, and tooltips read the counts of a match
  input for its columns (`a.n` for `a.mean`). Metric variables suggest
  names that are not plain DSL names quoted (`` `frame-time` ``,
  `` derived.`load time` ``). The legend of `trends` names a line by
  what sets it apart, such as `scenario.version: 1`, not by attributes
  that vary within another line (`run.status: —`): `frameNames`
  (`src/charts/render/labels.ts`) names frames of every chart by the
  differing attributes that all frames have, and adds the ones only some
  frames have where those leave two frames of a panel with one name.
- Node graph editor for charts in the web UI (FR-23, FR-25, FR-26,
  [#33](https://github.com/sraesch/track-record/issues/33),
  [ADR 0024](docs/adr/0024-node-graph-editor.md), React Flow):
  `/charts/new` (with `?from=<id or name>` for a copy) and
  `/charts/:id/edit` replace the JSON dialog. Nodes are added, connected,
  moved, resized, renamed and removed on a canvas or in a list, each node type has
  a form for its settings, and any setting that takes a variable can be
  bound to one of the chart's variables. The graph is validated while it
  is edited (`POST /charts/validate`), with problems at their node and
  setting; the selected node is previewed on the latest run of each source
  (`POST /charts/run` with `until` and `preview`), marked as partial. A
  save names the revision the edit started from; after a
  `409 chart_changed` the work can be saved as a new chart or copied as
  JSON. Node positions are kept in the spec (`position`), with the
  `width` of a node that was resized on the canvas. The spec can
  still be edited as JSON from the editor. Derive and combine expressions
  complete attribute names, inputs and their columns. The editor fills the
  window: the chart's nodes and a palette of node types (search, click or
  drag onto the canvas) on the left, the canvas with the preview docked
  below it (resizable, can be hidden), and tabs for the node, the chart and
  its variables on the right, which collapse to a rail of icons like the
  side menu. The page scrolls over the canvas; Cmd or Ctrl with the wheel
  zooms it.
- Nodes on the chart editor's canvas show and edit their settings (FR-23):
  a head with type, id and output, a row per input, the required settings
  always, and the optional ones in sections that open and close
  (`section` in the catalogue). Simple settings are edited in the node;
  lists, expressions, the run filter, axes and bound settings show a
  summary (`graph/summary.ts`) and open in a dialog with the form's field
  (`forms/Setting.tsx`). `graph/NodeBody.tsx` does not import React Flow
  and is tested in jsdom. Nodes size to their content (232 to 360 px, rows
  aligned through CSS subgrid); dragging the right edge sets
  `position.width` (up to 960 px), and a double click on it removes it. The id in the head
  renames the node, a bin button removes it after asking, and a plug button
  on a connected input row disconnects it (an extra input of a match goes
  with it). Delete or Backspace removes a node only while it has the focus.
  The output row of a source counts the frames it provides: the source is
  run alone with a table up to the source and cancelled after the `start`
  event, before any point is read. That event gives `frames` for the
  source that `until` names (not with `view`): the selected samples that
  have every measurement and series the metric reads
  (`Selected::frames` in `service::charts::source`, from the rows of
  measurements and series), so the count agrees with the preview of the
  source (`excluded` there) and not with all selected samples
  (`docs/rest/charts.md`, `stream.ts` `sourceFrames`).
- Chart spec format 1 (FR-25, ADR 0022): a variable can be `optional`
  (without a value, the settings it stands for are left out), an entry of
  a list of attributes can be a variable that stands for its items
  (`["run", {"var": "along"}]`), and the `interp` of a resample can be a
  variable.
- The result of a chart run whose line shows annotations has the
  `annotations` of the runs, test cases and time range it covers (FR-18).
- Chart frames have the attribute `test_case.id` (family `sample`), the
  test case of the sample (FR-22).
- `server.config.chartMaxPoints` in the Helm chart sets
  `TR_CHART_MAX_POINTS`, the points one chart run may hold (NFR-7).
- In-app help under `/help` ([ADR 0025](docs/adr/0025-in-app-help.md)):
  Markdown pages in `frontend/src/help/content/en/`, whose folders are the
  page tree, search with MiniSearch that leads to the section of a hit,
  deep links to every page and section (`/help/<path>#<section>`, FR-21),
  a page per chart node and on groups and levels, visualizations and
  variables, and help links from every node form and every setting in it
  (FR-11, FR-22) and from the titles of the charts page and of a chart
  (`charts/pages/ChartsPage.tsx`, `ChartPage.tsx`, topic `charts`). A page
  on dashboards (`dashboards.md`, FR-25, FR-26: the list, creating,
  viewing, variables, placing charts and where they take their values
  from, saving, history) is linked from the list of dashboards, a
  dashboard and its editor (topics `dashboards` and `editDashboard`, in a
  new tab while editing); its screenshots come from
  `scripts/help-screenshots/pages/dashboards.ts`, which answers the
  dashboard request with a fixed dashboard of built-in charts and so
  saves nothing (typed as the API's `Dashboard`, so a change to it fails
  `tsc`). A page on API tokens and MCP (`api-tokens.md`, NFR-2,
  ADR 0028, ADR 0029: the scopes, creating, copying and revoking tokens,
  the machine address, connecting Claude Code and other MCP clients over
  streamable HTTP, the tools per scope) is linked from the start page,
  the title of the API tokens page (topic `apiTokens`) and, in a new tab,
  the dialog that shows a new token (topic `connectClient`, section
  `connect-a-client`); its screenshots
  (`scripts/help-screenshots/pages/api-tokens.ts`) answer the token
  requests with a fixed list and a made-up secret and so create no
  token. The REST API documentation is part of the help, without a copy:
  `docs/rest/` is shown at `/help/rest-api` (`mountedFolders` in
  `frontend/src/help/content.ts`), ordered as its `README.md` links its
  pages, and links are resolved in the repository as on GitHub, so help
  pages and REST pages link each other by relative path and links to
  other files (ADRs) open on GitHub; a test checks that those files
  exist ([ADR 0025](docs/adr/0025-in-app-help.md) updated). The chart node
  pages link the chart spec from "In the chart's JSON", and their links
  to a DSL page that was never written now lead to the expression
  language of `derived-metrics.md`; the start page, charts, variables,
  dashboards, glossary and API tokens pages link the REST pages that
  belong to them, and the REST README, chart spec and concepts link back.
  The **Edit as JSON** dialog of the chart editor links the chart spec
  (topic `chartSpec`, new tab). A page on aliases (`aliases.md`, FR-14,
  FR-7: the list, adding, changing, removing and setting again, the types
  of parameter values, what an alias changes in names, filters, cases,
  trends and charts, chains, the REST API) is linked from the title of the
  Aliases page (topic `aliases`), the start page, the glossary (new entry
  Alias), the source node and the API tokens page, and from
  `docs/rest/definitions.md`; its screenshots
  (`scripts/help-screenshots/pages/aliases.ts`) answer the alias list
  with the two seeded aliases and save nothing. The description of the
  Aliases page no longer promises "other dimension values": aliases cover
  client devices and parameters. A page on derived metrics
  (`derived-metrics.md`, FR-17, FR-17a, FR-12a, ADR 0017: the list, a
  metric's facts, creating one with the check and **Try it**, changing,
  renaming and deleting, the case execution section, no value and missing,
  the REST API) is linked from the title of the Derived metrics page
  (topic `derivedMetrics`), and a page on the expression language
  (`expression-language.md`, ADR 0009: names, numbers and operators,
  scalars and series, the functions and their named arguments, units, no
  value, missing and errors, writing in the app, the problems the check
  reports, the names of the derive and combine nodes, limits, examples) from
  the **Reference** panel of every expression field (topic
  `expressionLanguage`, new tab). The start page, the glossary (new entries
  Derived metric and Expression), source, derive, combine and variables
  link them instead of the REST reference, and `docs/rest/derived-metrics.md`
  links back. Their screenshots (`scripts/help-screenshots/pages/derived-metrics.ts`,
  `expression-language.ts`) fill in the editor on the seeded data and save
  nothing. A page on metrics and the unit catalogue (`metrics.md`, FR-7,
  FR-13a, ADR 0018: the list, where metrics come from and the upload
  conflict, changing the unit, value type, direction and description and
  what a new unit does to stored values and derived metrics, renaming,
  deleting, the quantities of the catalogue, where units are converted and
  custom units) is linked from the title of the Metrics page, at the
  section of the tab in view (topics `metrics` and `unitCatalogue`). The
  start page, the glossary, source, visualizations, the expression
  language and derived metrics link it, and `docs/rest/definitions.md`
  links back from Metrics and Units. Its screenshots
  (`scripts/help-screenshots/pages/metrics.ts`) open the Edit dialog
  without saving. A page on suites and scenarios
  (`suites-and-scenarios.md`, FR-7, FR-14: suites, scenarios and test
  cases, how versions come about and that a new scenario version is a
  different case, the list, the versions and what each changed, the
  definition of a version, the test cases with parameters after aliases,
  their tags and annotations, the REST API) is linked from the title of
  the Suites & scenarios page (topic `suites`). The start page, the
  glossary (new entries Scenario, Suite and Test case), source and aliases
  link it, and `docs/rest/definitions.md` links back; the help pages
  Metrics, Derived metrics and Expression language move one place down to
  follow the side menu. Its screenshots
  (`scripts/help-screenshots/pages/suites-and-scenarios.ts`) refuse every
  write, so tags and annotations stay as seeded. Pages on runs
  (`runs/`, FR-1, FR-2, FR-5, FR-6, FR-9 to FR-12, FR-21): `index.md`
  (what a run contains, as a Mermaid diagram, status and stale timeout, valid and invalid runs,
  the run list, every filter and More filters, parameter values with their
  JSON type, links), `run.md` (overview, tags, annotations, shared
  environment, case executions with their filters and corrections,
  marking a run invalid and valid, deleting it with the run ID),
  `case-execution.md` (overview, parameters after aliases, test case tags
  and annotations, device details, measurements and warmup, derived
  metrics, attachments, series charts) and `attachments.md` (which files
  are shown and how, the 1 MB limit of text, HTML only as a download,
  the page of a file) are linked from the titles of the Runs, run, case
  execution and attachment pages (topics `runs`, `run`, `caseExecution`,
  `attachments`). The start page, the glossary (new entries Attachment,
  Case execution and Run), suites and scenarios, aliases, metrics, derived
  metrics and source link them, and `docs/rest/runs.md` and
  `docs/rest/lifecycle.md` link back. Their screenshots
  (`scripts/help-screenshots/pages/runs.ts`) refuse every write, so the
  dialogs to mark a run invalid and to delete it change nothing. The
  built-in charts (FR-16, FR-18, FR-19, FR-27) get the folder
  `built-in-charts/`: `index.md` (the variables they share, the run
  filter with validity and aliases, the rules they keep, Duplicate,
  Export, the REST API and MCP), `trends.md` (statistics for y, low and
  high, marks and annotations, x over SUT versions, relative values
  against `reference_run`), `compare.md` (`along`, the reference run
  filter and the error of a reference with several values, the columns
  and differences, not computable, the ⇆ marks of `sut.id` and
  `environment.id`, `exclude`) and `series.md` (series only, the grid,
  `split`). The pages of Trends, Compare and Series link to them (topics
  `trends`, `compare`, `series`), the start
  page, glossary, aliases, derived metrics, expression language, suites
  and scenarios, runs, variables, line and table link them, and
  `docs/rest/charts.md` links back. Their screenshots
  (`scripts/help-screenshots/pages/built-in-charts.ts`) open the charts
  with their values in the address; the wide comparison table is shown
  in two pictures. The saved charts (FR-20, FR-21, FR-26) and the chart
  editor (FR-23, ADR 0024) get `charts/saved-charts.md` (the list, a
  chart's page with its run, the reasons it cannot run and the values in
  the address, Export with its formats and file names, Duplicate,
  History and Restore, revisions saved by metric renames and MCP,
  deleting and what keeps a chart from it) and `charts/editor.md` (the
  workspace, building a first chart step by step, adding, connecting,
  moving, renaming and removing nodes with the pointer and the keyboard,
  a node on the canvas, the inspector tabs, the problems as complete and
  valid, the preview, saving, the conflict of `chart_changed`, Edit as
  JSON). The list of charts links to the first (topic `savedCharts`), a
  saved chart's page to its section "A chart's page" (`chartPage`), and
  the editor's bar gets a **?** that opens the second in a new tab
  (`chartEditor`, key `chartEditor.helpSubject`), so that leaving the
  editor does not ask to discard the work. The start page, the charts
  overview, visualizations, variables and dashboards link to them; the
  glossary gets node and revision. Their screenshots
  (`scripts/help-screenshots/pages/saved-charts.ts`, `editor.ts`) show a
  saved chart that the app gets from fake answers (the list keeps the
  server's built-in charts); its runs go to `POST /charts/run` with its
  spec, and saves, restores and deletes are aborted or answered with a
  fake `409 chart_changed`. `getting-started.md` (first in the tree)
  tours the app: how the harness uploads (FR-1) and how to connect it
  with a Write token, a Mermaid diagram of the ways in and out, the side
  menu and top bar, view state in the address (FR-21), looking at runs,
  the built-in charts, own charts and dashboards, the definitions pages,
  MCP and the main terms. The help's start page points to it, and the
  empty run list links to its section on connecting the harness (topic
  `connectHarness`, key `runs.emptyHelp`; its screenshot in
  `scripts/help-screenshots/pages/getting-started.ts`). The screenshots of
  the chart help are retaken for the preview tree (ADR 0027): the scripts
  wait for the tree and crop at its rows (`treeUntil`, `closeFirstFrame`,
  `firstFramePoints` in `lib.ts`), and the examples of the nodes and
  visualizations read the latest run (`latestRunFilter`), as the old
  preview did, so their counts in the text still hold; the source page
  keeps 10 runs and gives their counts. The descriptions of the pictures
  say what the tree shows. `troubleshooting.md` lists what to check by
  symptom and links to the sections that explain it: runs not in the list
  (FR-9), running and aborted runs (FR-2), refused uploads (`401
  unauthorized`, `403 forbidden`, `409 conflict`,
  `metric_definition_conflict`, `run_not_running`; FR-3, FR-13a), runs
  missing from a trend, split trends (scenario versions, aliases; FR-7),
  Compare without a reference, no value (FR-12a), fewer samples, charts
  that do not save or run, the limits of a source, and metrics that cannot
  be deleted. The start page and Getting started link to it.
  `HelpPage.test.tsx` loads the help's chunk in a
  `beforeAll`, since transforming every page on the first import took
  over the 3 s of `findBy` in a full run. Vite may read `docs/rest/`
  (`server.fs.allow`), and the frontend image is built from the
  repository root (`docker build --file frontend/Dockerfile .`,
  `frontend/Dockerfile.dockerignore` instead of `frontend/.dockerignore`;
  CI, `deploy/local/up.sh` and the docs follow). Settings link to their section through a map from node
  type and setting (`frontend/src/charts/editor/forms/help.ts`), which a
  test holds to the help's sections and to the editor's catalogue; the
  Variables tab and a setting bound to a variable link to the page on
  variables. A test checks every link and image of the pages.
  Screenshots come in a light and a dark version, shown by the color mode;
  `npm run help:screenshots` (Playwright) takes them from the seeded app,
  with a module per page (`scripts/help-screenshots/pages/`). A glossary
  explains frame, metric and sample. Pages under `/help` hide the app's
  side menu; the help's page tree takes its place.
- Diagrams in the help ([ADR 0026](docs/adr/0026-help-diagrams.md)):
  ```` ```mermaid ```` blocks are drawn by a lazily loaded `MermaidView`
  in the colors of the app's tokens, light and dark, and show as code if
  they cannot be drawn. A test parses every diagram. The page on groups
  and levels has the first one.
- Help with expressions in the web UI (FR-17a): completion grouped by
  kind with the units and descriptions of metrics and derived metrics,
  series offered as `series.name` and only series after `series.`,
  completion on focus of an empty field, hover tooltips on functions and
  names, a searchable reference panel next to the field that inserts at
  the cursor (replacing the DSL reference of the derived metric editor),
  and a fix for a series written as a scalar. `Metric` in `GET /metrics`
  (both ports and MCP) gains `has_measurements` and `series_x_units`,
  which tell how a metric is stored.
- MCP tools that design charts and dashboards for tokens with scope
  `write` (FR-26, NFR-2,
  [ADR 0028](docs/adr/0028-charts-and-dashboards-saved-through-mcp.md)):
  `create_chart`, `update_chart`, `restore_chart`, `delete_chart`,
  `list_chart_revisions` and the same for dashboards, through the same
  services as the UI port (revision checks, `builtin_chart`,
  `chart_in_use`). The read tool `get_chart_spec_reference` returns the
  chart spec for agents that write specs (built into the server image).
  Saving through the machine REST API stays impossible, and so does
  invalidating or deleting runs with a token.
- Documentation of the machine REST API (`/api/v1`) in
  [docs/rest/](docs/rest/): conventions, errors, ingestion, runs and
  results, definitions, tags and annotations, derived metrics and charts.
- Requirements FR-22 to FR-27 for the chart and dashboard designer and
  [ADR 0022](docs/adr/0022-chart-and-dashboard-designer.md)
  ([#23](https://github.com/sraesch/track-record/issues/23),
  [#24](https://github.com/sraesch/track-record/issues/24));
  FR-7, FR-11, FR-12a, FR-16 to FR-21, NFR-2, NFR-6 and NFR-7 changed with
  them. The rules on pooling runs, mixing scenario versions and counting
  no value now hold in the built-in charts only.
- Claude Code skills for development: `cross-review` (Codex reviews a
  branch before its PR), `implement-issue` (from a GitHub issue to a
  merged PR) and `adr` (writing and updating ADRs).

### Changed

- All ADRs follow the format of the `adr` skill (context with the options
  considered, decisions with their reasons, consequences). The chart spec
  reference moved from ADR 0022 to
  [docs/rest/chart-spec.md](docs/rest/chart-spec.md), the DSL grammar and
  limits from ADR 0009 to
  [docs/rest/derived-metrics.md](docs/rest/derived-metrics.md).
- `deploy/local/up.sh` also creates NodePort Services for the frontend
  (30088) and the machine API (30089), so the Vite dev server and a harness
  reach the local stack without `forward.sh`; the UI port stays unexposed
  (NFR-2). A VS Code launch configuration points the dev server there.
- In the chart editor, **Save** without a title opens the **Chart** tab,
  focuses the title field and marks it as missing; the note next to
  **Save** leads there too. Only an incomplete graph or a running save
  disables it (FR-23).
- The chart editor previews a node on all runs, no longer on the latest run
  of each source, and loads its output on demand (FR-23, NFR-7,
  [ADR 0027](docs/adr/0027-preview-of-a-node-on-demand.md)): a chart run
  with `until` takes a `view` and answers with a `level` (a page of groups
  or frames, without points, with the attributes the frames share) or the
  `points` of one frame instead of `result`. Every answer has a
  `fingerprint`; a follow-up that names one of an output that changed
  since ends with `409 preview_changed`. The tree draws only the rows in
  view (new dependency `@tanstack/react-virtual`) and loads only the parts
  they show.
- The preview of a node in the chart editor is a tree (WAI-ARIA tree view)
  of groups, frames, attributes and points (FR-23): frames are named by
  the attributes that set them apart, attributes that every frame below a
  level shares are shown once there, and the first path is open.
- The nodes of a chart can be previewed before it has a visualization
  (FR-23): a chart run with `until` no longer needs one, and
  `POST /charts/validate` says so in the new field `previewable`, with the
  problems and the output of each node of such a spec.
- `ChartSummary` and `Chart` have `id`, `revision`, `created_at` and
  `updated_at` only for saved charts; built-in charts have `builtin`
  instead. The path parameter `chart_id` takes an id or the name of a
  built-in chart (FR-27, [#36](https://github.com/sraesch/track-record/issues/36)).
- Chart runs after the review of the designer branch (FR-16, FR-20,
  FR-22, NFR-7):
  - The `error` event of a chart run has a `status`, the HTTP status the
    same problem has before the stream starts; MCP `run_chart` errors
    during a run have `status`, `code` and `detail` like every other tool
    error, plus `node` and `setting`.
  - An export (`format`) evaluates the chart before the file starts: a
    node that fails on the data is `422 chart_failed`, more points than
    the chart may hold or a column named like an attribute is
    `422 validation_failed`, instead of a `200` that breaks off.
  - The built-in `compare` takes only parameters (`param.<name>`) in
    `exclude`; another attribute is `422 invalid_chart`.
  - `param.*` and `asset.*` are patterns, not attribute names: a key or a
    role that names one is a validation problem.
  - Progress is reported after every batch a source loads, not every
    2,000 samples, and a run whose client went away stops loading and
    gives its database connection back.
  - Evaluating metric expressions, converting, serializing and exporting
    results run off the async runtime, so a large chart no longer stalls
    other requests.
  - A dashboard variable that feeds a chart's metric or run filter
    variable of another type counts as a use of the metric it names and
    is renamed with it (FR-26).
  - The metric and derived metric dialogs of the web UI name the charts
    and dashboards that use them: delete is blocked as on the server, and
    a rename says that they get a new revision (FR-17, FR-26).
  - Dashboards compact their layout in view mode, so the tab order
    follows the charts as drawn.
  - In the chart editor, renaming a match input renames it in combine
    expressions and prefixed names below; the JSON dialog refuses
    duplicate node ids; the source form converts run filter fields with
    the rules of the variable form (`parseFilterField`: integers only,
    blank list items dropped, an empty field left out) (FR-11, FR-23).
  - Lines over 60 points keep a dot for a point whose neighbours are not
    drawn; bars with error bars cannot be hidden from the legend, since
    the whiskers would not follow; bar and heatmap tooltips say "not
    computable" like lines and tables (FR-12a, FR-24).
  - The expression editor highlights again when its mode or the names of
    match inputs change, not only on typing.
- Uploads reject a parameter whose name contains a backtick (`` ` ``) with
  `422 validation_failed` (FR-4): expressions quote names in backticks, so
  such a parameter could not be read in a chart's derive expression. An
  identical retry of a case execution stored before keeps returning 200
  (FR-3).

### Removed

- **Breaking:** the analysis endpoints of the machine API and the MCP
  analysis tools (FR-12, FR-16, FR-18 to FR-20, FR-27,
  [#37](https://github.com/sraesch/track-record/issues/37)). The built-in
  charts return their numbers; run them with
  `POST /api/v1/charts/{name}/run` (MCP `run_chart` with `chart_id`).
  [docs/rest/analysis.md](docs/rest/analysis.md) maps every old field.
  Also gone on the UI port (`/ui/api/v1/analysis/*`).
  - `POST /api/v1/analysis/aggregates`: `trends`, whose points carry the
    statistics `a.*` per run, case and device.
  - `POST /api/v1/analysis/trend`: `trends`, narrowed to the case and
    device with `filter`; `reference_run` for `reference_run_id`, `x:
    "sut.commit"` for `order_by: sut_version`.
  - `POST /api/v1/analysis/compare`: `compare`, with `along` for the
    dimension and a run filter as `reference`.
  - `POST /api/v1/analysis/series/aggregate`: `series`.
  - `POST /api/v1/analysis/series/overlay`: `series` with
    `split: ["sample.id"]`; without a grid, a spec of a source and a line.
  - `POST /api/v1/analysis/export`: `format` on a chart run; `trends` for
    `level: aggregates`, a spec of a source and a table for
    `level: samples`.
  - MCP `aggregates`, `trend` and `compare`: `run_chart` with `chart_id`
    `trends` or `compare`.

### Fixed

- The help of the name of a new derived metric said that it cannot be
  changed later; it now points to **Rename** (FR-17).
- A chart whose panels each hold one frame no longer names it `#1` in the
  legend (FR-24): frames that differ in no attribute are numbered only when
  a panel holds more than one.
- Chart nodes that would silently drop everything now report a problem
  (FR-22): `select_latest` on frames or points without `run.id` (after a
  merge across runs) is a validation problem on `target`, also for the
  inputs of a match level above it; a `derive` that no frame gets fails
  the run with the most common reason and how often it hit, on `unit` for
  a declared unit the result does not convert to, otherwise on
  `expression`. See `docs/rest/chart-spec.md`, "Format 1".
- Chart editor findings from writing the help (FR-22 to FR-25):
  - Units of expressions cancel equal symbols and halve even powers under
    `sqrt`: `s/s` is no unit, `px*px` is `px^2`, `sqrt(px^2)` is `px`. This
    holds for derived metrics, derive and combine.
  - An optional variable can stand for a source's whole run filter or one
    of its fields, which is then left out.
  - A combine with `unmatched: keep` takes the units of an input without
    any frames from validation, instead of giving its columns no unit.
  - Validation rejects a log scale on a category axis and a color level on
    a heatmap, whose levels are `["panel"]` by default.
  - The filter problem for a condition on a column and the DSL's syntax
    error name what the setting and the expression mode take.
  - Choice, level, input and variable fields of the editor show their
    problems as errors; the "no fitting variable" hint is no longer
    replaced by the server's `there is no variable ""`, and a run filter
    variable shows its problem once. Number fields say their range and
    show their default.
  - Axis labels read "Unit of value"; category axes offer no log scale and
    a heatmap's levels can only be panels.
  - Derive and combine completion offer only numeric attributes, and only
    numeric parameters after `param.`.
  - Axis names say "mean of load_time" only for function columns, not for
    columns a combine of matched frames computes; frame names leave out a
    partner's attribute that equals the own one; float32 series values are
    shown as stored (43.7, not 43.7000007629395).
- A NUL character in a text or JSON value is rejected with
  `422 invalid_value` on every endpoint instead of failing with `500`.
- The OpenAPI documents (`backend/openapi/machine.json`, `ui.json`) declare
  error responses as `application/problem+json`, the media type the server
  sends, instead of `application/json`. Clients generated from them, such as
  the web UI's API types, now match the actual responses.
- Custom units with spaces (`render passes`) keep their meaning in unit
  algebra (FR-13a, FR-17): the units a derived metric or a derive node
  computes from them, such as `render passes*render passes` or
  `sqrt(...)` of it, read back as the same unit, instead of becoming a
  custom unit of their own that converts to nothing. Spaces around a unit
  symbol no longer count either (`kB / s` is `kB/s`). The same holds for
  custom units whose names start with a digit (`1000 ops`), and a
  denominator with `·` is put in parentheses (`m/(s·s)`). A unit whose
  exponents overflow converts to no other unit.
- Aliases of numeric parameter values match the exact value (FR-14):
  integers beyond 2^53 no longer share an alias with their neighbours;
  `10` still matches `10.0`.
- Derived metrics and analysis views check an expression once per
  combination of input units under a key that no unit text can fake: a
  unit or x dimension containing `|` or `;` no longer reuses the check of
  another sample (FR-17).
- Units are read to a nesting of 64 parentheses or square roots; a deeper
  unit from the data is a custom unit as it is instead of exhausting the
  server's stack (FR-13a).
- The Metrics page marked every unit that is not a symbol of the catalogue
  as **Custom** and "not converted", also units built from catalogue units
  such as `kB/ms`, which convert like their parts (FR-13a). The server now
  decides: `Metric` and `DerivedMetric` have `unit_custom` (the unit is or
  contains a custom unit) and `unit_quantity` (the catalogue quantity it
  measures, also for `kB/ms`), from `UnitCatalogue::is_custom` and
  `quantity_of` in `track-record-core::units`. The unit label on the
  Metrics and Derived metrics pages marks only custom units and names the
  quantity of combined ones, the Unit catalogue tab lists combined units
  under **Combined units** apart from **Custom units**, and the texts of
  the Edit dialog and of custom units say what converts. Tests in
  `tests/metrics.rs`, `metricModel.test.ts` and `MetricsPage.test.tsx`;
  `docs/rest/definitions.md`, `docs/rest/derived-metrics.md` and
  `metrics.md` in the help describe it.

## [0.1.0] - 2026-11-23

### Added

#### Database

- PostgreSQL schema for definitions, dimensions, results, attachments,
  annotations and API tokens, with pgTAP tests (`db/test.sh`)
  ([ADR 0004](docs/adr/0004-database-schema.md),
  [#1](https://github.com/sraesch/track-record/pull/1)). The schema enforces
  the core invariants itself:
  - Results use client-generated UUIDs, so retried uploads hit the existing
    row (FR-3).
  - Results are immutable through triggers (FR-6, FR-8). The only hard
    delete is `delete_run()` (FR-10).
  - Suites, scenarios and aliases are versioned and deduplicated by content
    through the `ensure_*` functions (FR-7).
  - Stale running runs are aborted by server time since the last upload,
    never by their measured start time (FR-2).
  - Only raw values are stored: finite measurements, one series per sample
    and metric, and x never decreases (ADR 0002).
  - A unit catalogue with conversion factors; numeric parameters can carry a
    unit (FR-13a).
  - Alias values keep their JSON type (FR-14).
- Database image `track-record-db` on PostgreSQL 18, which applies all
  migrations on first start ([ADR 0006](docs/adr/0006-database-image.md),
  [#2](https://github.com/sraesch/track-record/pull/2)). For upgrades it runs
  as the migration job `track-record-migrate`.
- `db/migrate.sh` applies pending migrations, one transaction each, and
  records them with a checksum. It refuses changed or missing migrations and
  is safe to run concurrently (#2).

#### Backend

- Rust backend with two ports
  ([ADR 0008](docs/adr/0008-backend-service.md),
  [#5](https://github.com/sraesch/track-record/pull/5)):
  - The machine port serves `/api/v1` with API tokens (`read`, `annotate`,
    `write` scopes).
  - The UI port serves `/ui/api/v1` without tokens and is the only place
    for invalidation, hard delete, tokens, aliases and changes to metric
    definitions (NFR-2).
- Incremental, idempotent ingestion with `PUT` on client UUIDs (FR-1 to
  FR-6): runs, case executions with inline samples and series, samples,
  series, attachments and closing a run. An identical retry answers 200,
  different content 409 (#5).
- Reading runs with the FR-11 filters and cursor paging; run and case
  execution details, series points, attachment downloads and definition
  lists. Aliases apply in one shared query layer (FR-14) (#5).
- Tags and annotations, invalidation (FR-9), hard delete with the run ID as
  confirmation (FR-10), API token management, and a job that aborts stale
  runs (FR-2) (#5).
- The derived metric DSL in `track-record-core::dsl`: parser, type and unit
  check, evaluation and composition (FR-17, FR-17a)
  ([ADR 0009](docs/adr/0009-derived-metric-dsl-and-analysis.md),
  [#6](https://github.com/sraesch/track-record/pull/6)). A derived metric
  can have no value, which is counted, not treated as missing (FR-12a).
- Statistics and series operations: mean, median, percentiles, standard
  deviation and confidence intervals; interpolation, reductions,
  resampling and downsampling (#6).
- Analysis endpoints that take a view spec with a run filter and a DSL
  expression as metric (FR-21) (#6):
  - aggregates per run, case and device (FR-12);
  - trends with device, environment and SUT version markers and annotations
    (FR-18);
  - comparisons along run, device or parameters, streamed as NDJSON and
    never pooling runs (FR-16, NFR-7);
  - series overlays and percentile bands (FR-19);
  - streamed CSV, NDJSON and Parquet export (FR-20).
- Series points can be downsampled with `?max_points=` (FR-19) (#6).
- MCP server at `/mcp` on the machine port (rmcp, stateless)
  ([#7](https://github.com/sraesch/track-record/pull/7)). Every token scope
  gets the read and analysis tools; only `annotate` tokens get the tag and
  annotation tools. There are no tools for uploads, invalidation, deletion,
  tokens or aliases.
- OpenAPI documents generated from code in `backend/openapi/`, checked by a
  test (#5).

#### Web UI

- The app shell: app bar, a side menu with every view, and light, dark and
  system color modes. On narrow screens the menu slides in over the page
  ([ADR 0010](docs/adr/0010-frontend-scaffold.md),
  [ADR 0011](docs/adr/0011-ui-shell.md),
  [#9](https://github.com/sraesch/track-record/pull/9)). Every view has a
  URL that reproduces it, filters included (FR-21).
- **Run list** with status, validity, SUT version, trigger and tags (FR-11)
  (#9, [#13](https://github.com/sraesch/track-record/pull/13)). It can be
  filtered by suite, status, trigger, branch, device, tags, date range,
  validity, commit, SUT tag, build configuration, scenario, asset, metric,
  parameters and shared environment. Only valid runs are shown by default
  (FR-9).
- **Run detail** ([#10](https://github.com/sraesch/track-record/pull/10)):
  - overview, tags, annotations, case executions and shared environment;
  - mark a run invalid and valid again (FR-9), and hard delete after typing
    the run ID (FR-10);
  - attachment previews in a dialog or on their own page: images, Markdown
    without its HTML, JSON and text
    ([ADR 0013](docs/adr/0013-attachment-previews.md)). Uploaded HTML is
    never rendered, and every file can be downloaded.
- **Case execution page**
  ([#12](https://github.com/sraesch/track-record/pull/12), #13, #17):
  - measurements per sample, with warmup samples dimmed (FR-12);
  - a chart per series metric, with a line per sample
    ([ADR 0015](docs/adr/0015-charting-library.md), Apache ECharts);
  - device details, attachments, and the link between a superseded upload
    and its correction (FR-6);
  - test case tags and annotations, which every execution of the case
    shows;
  - derived metric values, including no value and missing inputs (FR-12a).
- **Aliases page** for client device names and parameter values (FR-14)
  (25f0fa9). Aliases can be added, changed, removed and set again, and
  parameter values keep their JSON type.
- **Metrics page** with one definition per metric, the unit catalogue and
  the custom units the results use (FR-7, FR-13a)
  ([#16](https://github.com/sraesch/track-record/pull/16), #17). Metrics
  can be edited, renamed and deleted.
- **Derived metrics page**
  ([#17](https://github.com/sraesch/track-record/pull/17)):
  - lists each metric with what it uses and what uses it;
  - an editor that the server checks while you type (FR-17a), with a
    preview on a case execution
    ([ADR 0016](docs/adr/0016-expression-editor.md), CodeMirror 6);
  - create, change, rename and delete.
- **Suites & scenarios page** with the versions of each definition and what
  each one changed (FR-7)
  ([#18](https://github.com/sraesch/track-record/pull/18)). It also lists
  the test cases of a scenario version, with their tags and annotations.
- **API tokens page**: list, create with the secret shown once, and revoke
  (NFR-2) ([#19](https://github.com/sraesch/track-record/pull/19)).
- App icon as favicon and in the app bar.
- **About page** at `/about`, opened from the app bar, which shows
  [frontend/APP_CHANGELOG.md](frontend/APP_CHANGELOG.md) formatted as
  Markdown.
- `npm run seed` fills an empty database with test data for UI development
  through the public APIs (#9).

#### Deployment and CI

- GitHub Actions CI for the database, backend and frontend, running the
  same scripts as local development
  ([ADR 0005](docs/adr/0005-ci.md), #1, #5, #9).
- The images `track-record-db`, `track-record-server` and
  `track-record-frontend` are published to GHCR for amd64 and arm64 on
  pushes to `develop`, `main` and `v*` tags
  ([ADR 0007](docs/adr/0007-image-publishing.md),
  [ADR 0014](docs/adr/0014-server-and-frontend-images.md),
  [#3](https://github.com/sraesch/track-record/pull/3),
  [#11](https://github.com/sraesch/track-record/pull/11)). Build stages
  cross-compile instead of running under emulation.
- Old `sha-` images beyond the newest 10 are deleted after each publish
  ([#4](https://github.com/sraesch/track-record/pull/4)).
- The server image runs on `distroless/cc` as a non-root user
  ([#8](https://github.com/sraesch/track-record/pull/8)).
- The frontend image is nginx, serving the UI and proxying `/ui/api`
  without buffering, so streamed results pass through (NFR-7) (#9).
- `deploy/local/` runs the whole stack on Docker Desktop Kubernetes for
  trying the UI (#9). This is not the Helm chart.
- A Helm chart for the whole stack, `deploy/helm/track-record/`
  ([ADR 0021](docs/adr/0021-helm-chart.md), NFR-1, NFR-2): the published
  images, an optional in-cluster database (or an external PostgreSQL 18),
  `track-record-migrate` as a pre-upgrade hook (pre-install too with an
  external database), the server scaled horizontally on a `ReadWriteMany`
  attachment volume, and separate ingresses or Gateway API routes for
  machine clients (`/api`, `/mcp`) and the web UI. The UI port has its own
  cluster-internal Service, and NetworkPolicies let only the frontend reach
  it. Data volumes and the generated database password survive
  `helm uninstall` (FR-8). `deploy/helm/test.sh` (lint, template,
  kubeconform, access rules) and `deploy/helm/install-test.sh` (install,
  upload, upgrade on a real cluster) run in CI, and release tags publish
  the chart to `oci://ghcr.io/sraesch/charts/track-record`.
- A release process: `develop` is merged into `main` and tagged `vX.Y.Z`,
  and a GitHub Release carries the matching section of this file
  ([ADR 0020](docs/adr/0020-release-process.md)). The steps are the Claude
  Code skill `release` in `.claude/skills/release/`.

### Changed

These changes happened on `develop` before this release. They matter only
for databases that ran a `develop` image; the first one concerns only the
web UI.

- The web UI is built on the **Graphite** design system instead of MUI
  ([ADR 0019](docs/adr/0019-graphite-design-system.md)): denser pages,
  dark by default where the system is dark, Lucide icons and the Geist
  fonts bundled with the app (no requests to Google Fonts). On wide screens
  the side menu collapses to a rail of icons instead of disappearing.

- Derived metrics are no longer versioned: each has one definition, which
  can be changed (FR-7, FR-17,
  [ADR 0017](docs/adr/0017-derived-metrics-without-versions.md), #17).
  `derived.<name>` is resolved by name when it is evaluated, so a change
  reaches every analysis, historical runs included. Migration 0011 keeps
  the latest version of each derived metric and drops the older ones.
- Uploaded metrics are no longer versioned
  ([ADR 0018](docs/adr/0018-metrics-without-versions.md), #17). Results
  refer to the metric, so stored values are read in its current unit and
  are never rewritten. Migration 0013 keeps the latest version of each
  metric. From now on, an upload with another unit or value type for an
  existing metric is rejected (409 `metric_definition_conflict`).

### Fixed

- A dialog no longer moves the focus to its first field while it fades in,
  so text typed into another field during that time stays where it was
  typed ([#14](https://github.com/sraesch/track-record/pull/14)).
- Frontend tests stay within their timeouts on loaded machines
  ([#15](https://github.com/sraesch/track-record/pull/15)).

[Unreleased]: https://github.com/sraesch/track-record/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/sraesch/track-record/releases/tag/v0.1.0
