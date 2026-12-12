# Charts

A chart is a graph of nodes that prepares frames and ends in one
visualization (FR-22, [ADR 0022](../adr/0022-chart-and-dashboard-designer.md)).
These endpoints run a chart spec and check one, list, read and run saved
and [built-in](#built-in-charts) charts, and list and read dashboards
(FR-26, FR-27). They need a token of
**any scope** and also exist on the UI port.

Creating, changing, restoring and deleting charts and dashboards is not
routed on the machine port. It is done in the web UI, or through MCP with a
`write` token (NFR-2, [ADR 0028](../adr/0028-charts-and-dashboards-saved-through-mcp.md)).
The MCP server has the same read tools: `list_charts`, `get_chart`,
`run_chart` (a saved or built-in chart, or a spec), `validate_chart`, `list_dashboards`
and `get_dashboard`, and `get_chart_spec_reference`, which returns the
[chart spec](chart-spec.md).

## The spec

A spec is JSON in format 1: `variables` and `nodes`. Each node has an `id`,
a `type`, its `input` (or named `inputs` for a match) and its settings. The
last node is the visualization. The [chart spec](chart-spec.md) defines
every node type and setting.

This trend of `load_time` gives one line per case and device, with the
mean of each run:

```json
{
  "format": 1,
  "variables": [{"name": "branch", "type": "text", "default": "main"}],
  "nodes": [
    {"id": "runs", "type": "source", "metric": "load_time",
     "filter": {"suite": "nightly", "sut_branch": {"var": "branch"}}},
    {"id": "lines", "type": "group", "input": "runs", "by": ["case", "device.name"]},
    {"id": "per_run", "type": "group", "input": "lines", "by": ["run.id"]},
    {"id": "samples", "type": "concatenate", "input": "per_run"},
    {"id": "ordered", "type": "sort", "input": "samples", "by": [{"key": "run.started_at"}]},
    {"id": "stats", "type": "reduce", "input": "ordered", "functions": ["mean", "ci_low", "ci_high"]},
    {"id": "chart", "type": "line", "input": "stats",
     "x": "run.started_at", "y": "mean", "low": "ci_low", "high": "ci_high"}
  ]
}
```

A source takes a [run filter](analysis.md#run-filter) and a metric
expression in the [expression language](derived-metrics.md). It gives one
frame per sample, with the attributes of the sample's run, SUT version,
environment, case, client device and sample. A text in the filter, or in
one of its lists, must not be empty or only spaces: leave out a field that
should filter nothing. An empty one is a problem of `filter.<field>`. The
same holds for the value of a variable that stands for a filter field, and
for the fields of a `run_filter` variable's value: an empty text there
fails the run with `422 invalid_chart`.

**Limits:**
- 100 nodes and 8 sources per graph.
- 2,000,000 samples per source.
- A budget of points that one run may hold, over all its sources and
  nodes: 10 million by default, set with `TR_CHART_MAX_POINTS`. The
  attributes of a frame count as points too, about 180 for the frame of
  one sample, so a source of scalars fits about 55,000 samples at the
  default, and half of that when two nodes read it, as in the built-in
  trend. The 2,000,000 samples a source may select are checked before the
  run streams; the budget fails while the run loads.

A run over a limit fails with a message that says how to stay below it:
narrow the filter of a source, or reduce the series in the metric
expression, e.g. `max(series.fps)`.

## Run a chart

```http
POST /api/v1/charts/run
```

Runs a spec that is not saved (FR-22, FR-23). All sources are read from
one snapshot of the database, so data uploaded or invalidated during the
run does not change what it sees.

Request body `RunChart`:

| Field | Type | Default | Meaning |
|---|---|---|---|
| `spec` | object | required | The spec |
| `variables` | map name → value | `{}` | Values of the chart's variables. A missing value takes the variable's default; without a default the run is rejected, unless the variable is `optional`: the settings it stands for are then left out |
| `until` | string | | Stops at this node and returns its output (a preview of a node). The spec need not have a visualization yet, and problems of nodes it does not evaluate do not stop the run; without `until`, every node must be valid, also one the visualization does not read |
| `preview` | boolean | `false` | Each source reads only the latest run that matches its filter |
| `max_points` | integer | `2000` | Most points per line for display, at least 2. Only applies to a `line` whose `y` is a column. Each frame keeps the minimum and maximum of each bucket of its points. A gap in a bucket stays a gap, unless `max_points` is 2: then minimum and maximum take priority |
| `format` | `csv` \| `json` \| `parquet` | | Returns the data as a file instead of events, see [Export](#export). Not with `until`, `preview`, `max_points` or `view` |
| `view` | `ViewRequest` | | With `until`: returns a part of the node's output instead of all of it, see [Parts of a node's output](#parts-of-a-nodes-output) |

The response is `application/x-ndjson`: one JSON event per line, each with
a `type`:

| `type` | When | Fields |
|---|---|---|
| `start` | First | `node` (whose output the result is), `partial`, `sources` (`[{id, samples, frames}]`), `total_samples` |
| `progress` | While the sources load | `done`, `total` (samples over all sources) |
| `result` | Once, on success | `node`, `partial`, `tree` (`ChartTree`), `excluded` (`Excluded` per source id), for a `line` with `annotations: true` the `annotations` (`Annotation`[]) of the runs, test cases and time range its points cover, and for a `line` or `scatter` with `attachments: true` the `attachments` (`ChartAttachment`[], below) |
| `level` | Once, on success of a `view` of a level, in place of `result` | `node`, `fingerprint`, `level` (`ChartLevel`), `excluded` |
| `points` | Once, on success of a `view` of a frame's points, in place of `result` | `node`, `fingerprint`, `points` (`ChartPoints`) |
| `done` | Last, on success | |
| `error` | Last, on failure | `status` (the HTTP status the same problem has before the stream), `code`, `detail`, and `node` and `setting` for an error of a node |

`partial` is `true` for a preview, and when `until` names a node other than
the visualization.

`ChartAttachment` is an attachment of a sample that the chart shows, with
its places on the x-axis ([ADR 0030](../adr/0030-attachment-metadata.md)):

| Field | Type | Meaning |
|---|---|---|
| `attachment` | `AttachmentMeta` | The attachment, with its `metadata` ([runs.md](runs.md#list-the-attachments-of-a-run)) |
| `places` | `[{dimension, unit, x}]` | One per `x` column of its sample's frames that it sits on: the x-dimension of the column, its unit (the axis unit) and the place in it |

An attachment sits on the lines or dots of its sample (the attribute
`sample.id` of a frame or point) where the role `x` names a column that
keeps the x-dimension of a series and the attachment's metadata has a
quantity under that name that converts to the column's unit. Lines that
merged samples, such as a median over them, have no `sample.id` and show
none. The list is ordered by sample and upload time.

`frames` is given only for the source that `until` names, and not with
`view`: the samples it selects that have every measurement and series its
metric reads, counted without reading points. Each gives a frame unless
its data does not fit the metric (an x unit that does not convert, say),
which only loading finds; those are in `excluded`. The chart editor shows
it on the node.

### Parts of a node's output

A node can give more frames and points than a client should hold. With
`view`, a run with `until` returns one part of the node's output
([ADR 0027](../adr/0027-preview-of-a-node-on-demand.md)); the chart editor
loads its preview this way, on all runs. The server keeps nothing between
requests: each part evaluates the chart again.

`ViewRequest`, all fields optional:

| Field | Type | Default | Meaning |
|---|---|---|---|
| `path` | integer[] | `[]` | Indices of the groups from the root to the level; `[]` is the root |
| `frame` | integer | | The points of this frame of the level (its index) instead of the level |
| `offset` | integer | `0` | The first child of the level, or the first point of the frame |
| `limit` | integer | `100` | Children or points to return, 1 to 1000 |
| `fingerprint` | string | | The `fingerprint` of the answer this part extends. If the node's output changed since (a new or invalidated run, a changed alias or derived metric), the run ends with an `error` of status `409`, code `preview_changed`: load the root again |

`ChartLevel`, the answer for a level:
- `total`: its children (groups or frames); `offset`: the first one given.
- `frame_count`: the frames in the whole level, all groups down.
- `shared`: attributes (`AttrJson` by name) that every frame of the level
  has with one value, except those shared by the levels above and the
  keys of the groups on the path. Empty for fewer than two frames.
- `groups` or `frames`: the page of children. A group has its `key`,
  `groups` (the groups directly below it, 0 if its members are frames) and
  `frame_count`. The first group of the first page also has `level`, the
  first page of its own level, and so on down: the path a preview opens at
  first. A frame has its `index`, the `attributes` that are not shared
  above, its `columns`, `points` (their number, not the points) and
  `input`.

`ChartPoints`, the answer for a frame: `total`, `offset`, `columns` and
the page of `points` (`ChartPoint`[]).

A path or frame that does not exist ends the run with an `error` of status
`400`. A `view` without `until`, or with `limit` outside 1 to 1000, is a
`400` before the stream starts.

Request errors are problem details returned **before** the stream starts.
These include a spec that is not well-formed or not valid, a missing
variable, an unknown `until` node, a source whose filter is invalid, and
too many samples. An error later ends the stream with an `error` event.
That can be data that does not fit a node (code `chart_failed`, e.g. two
partners with one key in a match), or the budget of points. A stream that
ends with neither `done` nor `error` was cut off.

`ChartTree` is the output of the node: either `groups` or `frames`.

| Type | Fields |
|---|---|
| `ChartTree` | `groups` (`ChartGroup`[]) or `frames` (`ChartFrame`[]) |
| `ChartGroup` | `key` (`[{name, value, unit}]`: the attributes it was formed by; `value` is `null` for the frames without one), `tree` (`ChartTree`) |
| `ChartFrame` | `attributes` (name → `{value, unit}`), `columns` (`[{name, unit, dimension}]`), `points` (`ChartPoint`[]), `input` (the input of a match it came from) |
| `ChartPoint` | `values` (one per column, in the order of `columns`; `null` is no value), `attributes` (only those in which the point differs from its frame) |

- Attribute values keep their JSON type: parameters stay numbers, strings
  or booleans.
- Times are RFC 3339 text.
- `unit` is left out when an attribute has none.
- `dimension` is set on the `x` of a series (`time`, `bytes`, ...).
- The values of each axis of the visualization come in one unit (FR-13):
  the `unit` of `axes.<role>` (`"axes": {"y": {"unit": "ms"}}`), else the
  unit of the first frame that has one. The columns and numeric attributes
  the roles name are converted to it; `low` and `high` follow `y` (or
  `value` in a bar), `compare` follows `value`. Without an axis unit,
  values that do not convert keep theirs; with one, they fail the run
  (`chart_failed`, setting `axes.<role>.unit`), as does a column on two
  axes with different units. Group keys are converted with the values.
  Categories (`category` of a bar or box, `x` and `y` of a heatmap) keep
  their values unless their axis names a unit; tables keep theirs.
  `low`, `high` and `compare` have no `axes` of their own. A value that the conversion
  takes out of range is no value. The export (`format`) holds the
  converted values as well, and [validate](#validate-a-chart) reports the
  columns of the visualization in these units. `log` is for drawing only.

Example: the trend above for two runs.

```bash
curl -sN -X POST "$TR_URL/api/v1/charts/run" \
  -H "Authorization: Bearer $TR_TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"spec\": $(cat trend.json), \"variables\": {\"branch\": \"main\"}}"
```

```text
{"type":"start","node":"chart","partial":false,"sources":[{"id":"runs","samples":4}],"total_samples":4}
{"type":"progress","done":4,"total":4}
{"type":"result","node":"chart","partial":false,"tree":{"frames":[{"attributes":{"device.name":{"value":"pixel-8"},"metric":{"value":"load_time"},"param.pipeline":{"value":"classic"},"param.size_mb":{"value":10,"unit":"MB"},"scenario.name":{"value":"load-model"},"source":{"value":"runs"},"sut.branch":{"value":"main"},...},"columns":[{"name":"mean","unit":"s"},{"name":"ci_low","unit":"s"},{"name":"ci_high","unit":"s"},{"name":"n","unit":""},{"name":"n_no_value","unit":""}],"points":[{"values":[1.375,-0.2132755920218301,2.96327559202183,2.0,0.0],"attributes":{"run.id":{"value":"0f8b6f2e-4d1a-4c3e-9a57-2b8f3c1d9e01"},"run.started_at":{"value":"2026-11-01T10:00:00+00:00"},...}},{"values":[1.375,...],"attributes":{...}}]}]},"excluded":{"runs":{"missing":0,"errors":0,"first_error":null}}}
{"type":"done"}
```

(`{...}` and `...` shortened.) Reading the stream in Python:

```python
import json, requests

with requests.post(f"{TR_URL}/api/v1/charts/run", json={"spec": spec}, stream=True,
                   headers={"Authorization": f"Bearer {TR_TOKEN}"}) as r:
    r.raise_for_status()
    for line in r.iter_lines():
        event = json.loads(line)
        if event["type"] == "result":
            tree = event["tree"]
        elif event["type"] == "error":
            raise RuntimeError(event["detail"])
```

| Status | Code | When |
|---|---|---|
| `400` | `bad_request` | `format` with `until`, `preview`, `max_points` or `view`; `max_points` below 2; `view` without `until` or with `limit` outside 1 to 1000 |
| `422` | `invalid_chart` | The spec is not well-formed or not valid (e.g. a field a source filter does not have, such as `limit` or `cursor`), a variable has no value or one of the wrong type, `until` names no node. `detail` lists the problems; use [validate](#validate-a-chart) to get them per node and setting |
| `422` | `invalid_expression` | The metric expression of a source is invalid |
| `422` | `validation_failed` | A source selects more than 2,000,000 samples, or its filter or options do not fit |
| `422` | `invalid_request_body` | Unknown field or wrong type in the body |

### Export

With `format`, the response is the data that reaches the visualization as
a file (FR-20), with one row per point. Its columns are:

- every attribute of the frames and points, by name (`run.id`,
  `device.name`, `param.size_mb`, ...);
- `input`, if a frame came from a match;
- the columns of the frames (`x`, `y`, `mean`, ...), in the order they
  first appear.

An attribute or column with a unit gets a `unit(<name>)` column after it
(`unit(param.size_mb)`, `unit(mean)`). No attribute or chart column can
have such a name.

| Format | `Content-Type` | File name |
|---|---|---|
| `csv` | `text/csv; charset=utf-8` | `track-record-chart.csv` |
| `json` | `application/x-ndjson` (one object per row) | `track-record-chart.ndjson` |
| `parquet` | `application/vnd.apache.parquet` | `track-record-chart.parquet` |

- A column's type is the type all its values share: booleans, integers
  (that fit 64 bits), numbers (exact as 64-bit floats), text, or times
  (RFC 3339 text).
- Values never lose their type or digits. A column of lists, of integers
  that a float cannot hold exactly, or of mixed types (the number `10` in
  one case, the text `"10"` in another) holds JSON values. In NDJSON they
  are native, in CSV and Parquet JSON text: `10`, `"10"`, `["a"]`.
- An empty cell (`null` in JSON) is no value, or an attribute the point
  does not have. In CSV, a text column that has an empty text holds JSON
  text, so that `""` stays apart from an empty cell.
- A chart column that has the name of an attribute fails the export
  (`422 validation_failed`); rename it in the node that makes it.
- An export evaluates the chart before the file starts. Everything that
  would end an event stream with an `error` (a node that fails on the
  data, `422 chart_failed`; more points than the chart may hold,
  `422 validation_failed`) is a problem response instead, never a file
  that breaks off.

```bash
curl -s -X POST "$TR_URL/api/v1/charts/run" \
  -H "Authorization: Bearer $TR_TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"spec\": $(cat trend.json), \"format\": \"csv\"}" -o trend.csv
```

Errors before the start are problem details, as for events. An error after
the start aborts the transfer, so a cut-off file is never complete.

## Validate a chart

```http
POST /api/v1/charts/validate
```

Checks a spec without running it:
- **well-formed:** known node types and settings, unique ids, inputs that
  exist, no cycle, exactly one visualization, within the limits. Only a
  well-formed spec can be saved.
- **previewable:** well-formed, or all of that but the visualization, which
  is still missing. Its nodes can be run with `until`.
- **valid:** the expressions, attributes, variables, columns, units and
  group levels fit. Only a valid spec can run.

Settings that are variables are checked with their defaults. The answer is
always `200`; problems are part of it.

Request body `ValidateChart`: `spec` (object).

Response `ChartValidation`:

| Field | Type | Meaning |
|---|---|---|
| `well_formed` | boolean | The spec can be saved |
| `previewable` | boolean | Nodes can be run with `until`: well-formed, or only without a visualization yet. Then the first problem says the visualization is missing, and `problems` and `nodes` cover the nodes there are |
| `valid` | boolean | The spec can run |
| `problems` | `ChartProblem`[] | `node`, `setting` (e.g. `metric`, `filter.sut_branch`, `functions[1]`, `variables[0].default`), `message`, and `start`/`end`: byte offsets inside the setting's expression, as the [expression validation](derived-metrics.md#validate-an-expression) gives them |
| `nodes` | map node id → `NodeShape` | The output of each node whose inputs could be checked; empty when the spec is not previewable |

`NodeShape`:
- `levels`: group levels, outermost first. Each is
  `{"kind": "group", "by", "except"}` or `{"kind": "match", "inputs"}`.
- `columns`: `[{name, unit}]`. `unit` is `null` when it is known only when
  the chart runs.
- `attributes`: the attributes frames and points can have. `param.*` and
  `asset.*` stand for every parameter and asset.

```bash
curl -s -X POST "$TR_URL/api/v1/charts/validate" \
  -H "Authorization: Bearer $TR_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"spec": {"format": 1, "nodes": [
        {"id": "runs", "type": "source", "metric": "load_time + nope"},
        {"id": "chart", "type": "table", "input": "runs", "columns": ["y"]}]}}'
```

```json
{
  "well_formed": true,
  "valid": false,
  "problems": [
    {"node": "runs", "setting": "metric", "message": "unknown metric nope", "start": 12, "end": 16}
  ],
  "nodes": {}
}
```

| Status | Code | When |
|---|---|---|
| `422` | `invalid_request_body` | No `spec`, or an unknown field |

## Built-in charts

Three charts ship with the server and are addressed by their names
instead of an id (FR-27): `trends` (FR-18), `compare` (FR-16) and
`series` (FR-19; in the web UI:
[Trends, Compare and Series](../../frontend/src/help/content/en/built-in-charts/index.md)).
They are listed first, read and run like saved charts
(`GET /api/v1/charts/trends`, `POST /api/v1/charts/trends/run`), and
cannot be changed, restored or deleted (`409 builtin_chart` on the UI
port); they have no revisions. A copy saved as an own chart can be
changed. Their variables are the fields of the analysis endpoints they
replaced ([how the old requests map](analysis.md#from-the-analysis-endpoints-to-charts));
`GET` returns the spec with them.

They keep the rules of the trend, comparison and series views by how they
are built: samples
of different runs are never pooled, a changed scenario version is another
case, and every aggregate has `n` and `n_no_value`.

**`trends`:** one line per case and client device, one point per run.

| Variable | Type | Default | Meaning |
|---|---|---|---|
| `metric` | metric | | The metric expression |
| `filter` | run filter | `{}` | The runs; narrow it with `scenario`, `param` and `client_device` |
| `unit` | text | the metric's | Unit of the values |
| `include_warmup` | boolean | `false` | |
| `x` | attribute | `run.started_at` | `sut.commit` (or another SUT attribute) for a trend over SUT versions |
| `reference_run` | list of text | `[]` | The reference run: a list with its id (lowercase, with hyphens, as `run.id` reads), or empty for none. `relative`, `relative_low` and `relative_high` are the values divided by its mean; without a reference they have no value |
| `confidence` | number | `0.95` | Of `ci_low` and `ci_high` |
| `y`, `low`, `high` | attribute | `a.mean`, `a.ci_low`, `a.ci_high` | What is drawn; `relative` and its band for normalized values |

Each point has the columns `a.n`, `a.n_no_value`, `a.mean`, `a.median`,
`a.stddev`, `a.min`, `a.max`, `a.p5`, `a.p25`, `a.p75`, `a.p95`,
`a.ci_low`, `a.ci_high`, `b.mean` (the reference) and the relative values.
All cases and client devices are lines of one chart, without panels
(no group level reaches the line chart); narrow the filter to the cases
to follow. Set `y`, `low` and `high` together: `relative`,
`relative_low` and `relative_high` have no unit, the others the
metric's. The line marks changes of
`sut.id`, `environment.id` and `device.details`, and the result carries the `annotations` of the runs, test cases and time
range it shows.

**`compare`:** one row per case and client device (the matching key),
one column per compared value, one point per run in time order.

| Variable | Type | Default | Meaning |
|---|---|---|---|
| `metric` | metric | | The metric expression |
| `filter` | run filter | `{}` | The runs |
| `along` | list of attributes | `["run.id"]` | What is compared: `["run.id"]`, `["device.name"]` or case parameters (`["param.codec"]`) |
| `reference` | run filter | | The reference: repeat the fields of `filter` and add the compared value, e.g. `{"run_id": [...]}`, `{"client_device": "pixel-8"}` or `{"param": ["codec=h264"]}`. Its latest run per row is the reference. It is read on its own, not within `filter`. A reference with several compared values in one row is an error of the node `pairs`, never a mix of them |
| `exclude` | list of attributes | `[]` | Parameters taken out of the matching key (`["param.preset"]`). Only `param.<name>`: another attribute is `422 invalid_chart` |
| `unit`, `include_warmup`, `confidence` | | | As for `trends` |

Each point has the statistics of `trends` (`a.*`), the reference mean
`b.mean`, and `difference`, `relative` and `ratio` against it. A difference
against no value, or without a reference, has no value. The table marks
where `sut.id` or `environment.id` differs from the reference's.

**`series`:** the series of a metric resampled on a grid per run, case and
client device.

| Variable | Type | Default | Meaning |
|---|---|---|---|
| `metric` | metric | | A series expression |
| `filter` | run filter | `{}` | The runs |
| `points` | number | `200` | Points of the grid |
| `from`, `to` | number | the range of the series | The grid, in `x_unit` |
| `interp` | text | `linear` | `linear` or `step` |
| `split` | list of attributes | `["run.id"]` | `["run.id"]`: the median with a band from the 25th to the 75th percentile per run; `["sample.id"]`: one line per sample |
| `unit`, `x_unit`, `include_warmup` | | | Units of y and x, and warmup samples |

Each point has `x`, `p50`, `p25`, `p75`, `n` and `n_no_value`.

## Saved charts

A saved chart has **revisions**: every save in the web UI adds one, and the
latest is the current definition. Reading and running a chart always use
the current revision. A chart can be saved with problems (a later change
to a metric can cause them anyway); it then cannot run until they are
fixed, and says so in `valid` and `problems`.

A chart uses the metrics and derived metrics that its metric expressions
(the `metric` of sources and the defaults of `metric` variables) refer to,
and the metric that a run filter names in its field `metric` as a
literal. When a metric or derived metric is renamed, every chart that uses
it gets a new revision with the new name; older revisions keep the old
name, so restoring one brings it back. One that a chart uses cannot be
deleted.

A dashboard uses what the defaults of its variables and the literal values
of its placements name, by type: a value of type `metric` is a metric
expression, one of type `run_filter` names a metric in its field `metric`.
A placement value has the type of the chart variable it is for. Renames
save a new revision of each dashboard that uses the metric, and deletes are
blocked by dashboards as by charts.

### List charts

```http
GET /api/v1/charts
```

The built-in charts, then the saved charts sorted by title. Response
`ChartSummary`[]:

| Field | Type | Meaning |
|---|---|---|
| `id` | integer | Chart id of a saved chart |
| `builtin` | string | Name of a built-in chart, instead of `id`, `revision` and the times |
| `revision` | integer | Number of the current revision, from 1 |
| `title` | string | |
| `description` | string | |
| `created_at` | timestamp | When the chart was created |
| `updated_at` | timestamp | When the current revision was saved |

### Get a chart

```http
GET /api/v1/charts/{chart_id}
```

`chart_id` is the id of a saved chart or the name of a built-in one.
Response `Chart`: the fields of `ChartSummary` and

| Field | Type | Meaning |
|---|---|---|
| `spec` | object | The spec of the current revision |
| `valid` | boolean | The chart can run with the current metrics and derived metrics |
| `problems` | `ChartProblem`[] | What keeps it from running, as [validate](#validate-a-chart) reports it |
| `dashboards` | `{id, title}`[] | Dashboards whose current revision places the chart |

```bash
curl -s "$TR_URL/api/v1/charts/3" -H "Authorization: Bearer $TR_TOKEN"
```

```json
{
  "id": 3,
  "revision": 2,
  "title": "Load time per run",
  "description": "",
  "created_at": "2026-11-29T10:00:00Z",
  "updated_at": "2026-11-29T11:30:00Z",
  "spec": {"format": 1, "variables": [], "nodes": [...]},
  "valid": true,
  "problems": [],
  "dashboards": [{"id": 1, "title": "Nightly"}]
}
```

| Status | Code | When |
|---|---|---|
| `404` | `not_found` | No such chart |

### Run a saved chart

```http
POST /api/v1/charts/{chart_id}/run
```

Runs the current revision of a saved chart, or a built-in chart by its
name. The request body is that of
[run a chart](#run-a-chart) without `spec`: `variables`, `until`,
`preview`, `max_points` and `format`, all optional. The response and its
errors are the same, plus `404 not_found` for an unknown chart.

```bash
curl -sN -X POST "$TR_URL/api/v1/charts/3/run" \
  -H "Authorization: Bearer $TR_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"variables": {"branch": "release"}}'
```

## Dashboards

A dashboard arranges charts and passes its variables to them (FR-27). Like
a chart it has revisions, and reading it gives the current one.

### List dashboards

```http
GET /api/v1/dashboards
```

The dashboards, sorted by title. Response `DashboardSummary`[], with the
same fields as `ChartSummary`.

### Get a dashboard

```http
GET /api/v1/dashboards/{dashboard_id}
```

Response `Dashboard`: the fields of `DashboardSummary` and

| Field | Type | Meaning |
|---|---|---|
| `variables` | `DashboardVariable`[] | `name`, `type`, `list` and `default`, as a chart declares its variables |
| `placements` | `Placement`[] | The charts on the dashboard |
| `charts` | `{id, title}`[] | The saved charts the placements name |
| `problems` | `{setting, message}`[] | What keeps a placed chart from getting the values of its variables, e.g. a value of the wrong type or a variable without value and default. `setting` is a path such as `placements[0].variables.branch` |

`Placement`:

| Field | Type | Meaning |
|---|---|---|
| `chart` | object | `{"id": 3}` for a saved chart, `{"builtin": "trends"}` for a built-in one |
| `layout` | object | `x`, `y`, `w`, `h`: position and size on the grid of the dashboard page, in cells |
| `variables` | object | Values for variables of the chart, by name: a literal, or `{"var": "<name>"}` for a variable of the dashboard. A chart variable left out gets the dashboard variable of the same name, else its default |

The same chart can be placed more than once, with other variables. To show
a placement, run its chart with the values resolved this way.

```json
{
  "id": 1,
  "revision": 4,
  "title": "Nightly",
  "description": "",
  "created_at": "2026-11-29T10:00:00Z",
  "updated_at": "2026-11-29T12:00:00Z",
  "variables": [{"name": "branch", "type": "text", "default": "main"}],
  "placements": [
    {"chart": {"id": 3}, "layout": {"x": 0, "y": 0, "w": 6, "h": 4}},
    {"chart": {"id": 3}, "layout": {"x": 6, "y": 0, "w": 6, "h": 4},
     "variables": {"branch": "release"}}
  ],
  "charts": [{"id": 3, "title": "Load time per run"}],
  "problems": []
}
```

| Status | Code | When |
|---|---|---|
| `404` | `not_found` | No such dashboard |
