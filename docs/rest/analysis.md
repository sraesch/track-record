# Analysis

Analysis across runs (FR-12 to FR-20) is done with [charts](charts.md): a
graph of nodes from sources to a visualization (FR-22). The trend, the
comparison and the series views are the [built-in charts](charts.md#built-in-charts)
`trends`, `compare` and `series` (FR-27). They are run like every chart,
with a token of any scope, and their data can be exported (FR-20).

The fixed analysis endpoints of 0.1.0 (`/api/v1/analysis/*`) and the MCP
tools `aggregates`, `trend` and `compare` are gone; the built-in charts
return the same numbers. [From the analysis endpoints to
charts](#from-the-analysis-endpoints-to-charts) maps each old request to
a chart run.

## Run filter

Chart sources select runs with a `filter` object; `GET /runs` takes the
same fields as query parameters (FR-11). All given conditions must hold.

| Field | Type | Meaning |
|---|---|---|
| `run_id` | UUID[] | Only these runs |
| `suite` | string \| null | Suite name |
| `sut_commit`, `sut_branch`, `sut_tag`, `sut_build_config` | string \| null | SUT version fields, exact match |
| `started_after` | timestamp \| null | Measured start at or after this time |
| `started_before` | timestamp \| null | Measured start before this time |
| `started_within_days` | integer \| null | At least 1. Measured start within the last N days |
| `latest_runs` | integer \| null | At least 1. Of the runs that match all other conditions, only the N with the newest measured start |
| `since_tag` | string \| null | Measured start at or after that of the earliest run with this tag |
| `since_sut_tag` | string \| null | Measured start at or after that of the earliest run whose SUT version has this tag, e.g. a release |
| `status` | (`running` \| `completed` \| `failed` \| `aborted`)[] | Any of these statuses |
| `triggered_by` | `nightly` \| `manual` \| `ci` \| null | Trigger |
| `shared_environment_id` | integer \| null | Shared environment |
| `client_device` | string \| null | Client device name **after aliases** |
| `scenario` | string \| null | Scenario name |
| `asset` | string \| null | Asset name |
| `param` | string[] | Parameter filters `name=value`; all must hold |
| `metric` | string \| null | Metric name with a measurement or series in the run |
| `tag` | string[] | The run has **all** these tags |
| `validity` | `valid` \| `invalid` \| `all` | Default `valid`: invalid runs are excluded unless asked for (FR-9) |
| `limit`, `cursor` | | Paging of `GET /runs` only; a source filter does not have them (`422 invalid_chart`) |

**Case execution filters.** `client_device`, `scenario`, `asset`, `param`
and `metric` match runs with at least one **current** (not superseded) case
execution that satisfies all of them. In a chart source they also
restrict which case executions are used, not only which runs.

**Parameter values keep their JSON type.** The value after `=` is read as
JSON: `size=10` matches the number 10, `size="10"` the string `"10"`,
`progressive=true` the boolean. Anything that is not a JSON scalar is taken
as a string, so `codec=draco` matches the string `"draco"`. Parameter and
device filters compare the values **after aliases**. In a query string,
encode the value: `param=codec%3D%22draco%22`.

An empty filter (`{}` or no `filter`) selects all valid runs.

### Relative selection

A saved chart or view follows new runs (FR-21) when it selects runs relative to now
or to a marked run instead of by fixed timestamps:

- `started_within_days` counts back from the server's time at the request.
  Like every time filter it uses the measured start, never the upload time:
  a run imported today with an old start is not among "the last 7 days".
- `latest_runs` applies last, after every other condition, case execution
  filters included. Runs with the same start are ordered by id, as in the
  run list, so the selection is stable. In `GET /runs`, `limit` and
  `cursor` page through the selected runs.
- `since_tag` and `since_sut_tag` take the measured start of a marked run.
  The mark is looked up among **all** runs, whatever the other conditions
  say (valid or not, any branch), so `sut_branch=main` with
  `since_sut_tag=v1.2.0` works although the release run is not on `main`.
  When several runs have the mark, the earliest one counts, so a release
  that is measured again later does not shorten the selection. When no run
  has it, the request fails with `422 validation_failed` naming the tag.
- All given lower bounds must hold, so the latest of `started_after`,
  `started_within_days`, `since_tag` and `since_sut_tag` wins.
- A value below 1 for `started_within_days` or `latest_runs` is a
  `400 bad_request` in `GET /runs` and a `422 invalid_chart` in a chart
  source.


## Samples and statistics

These rules hold for every source of a chart, built-in or own:

- **Metric.** A source names its metric as an
  [expression](derived-metrics.md#expression-language): an uploaded metric
  (`load_time`), a series (`series.fps`), a derived metric
  (`derived.throughput`) or any expression (`max(series.fps)`). Without a
  `unit`, values are in the unit the expression has with the current
  metric units.
- **Selection.** Invalid runs are left out unless the filter's `validity`
  says otherwise (FR-9), warmup samples unless `include_warmup` is `true`
  (FR-12). Superseded case executions never count. Devices and parameter
  values are read after aliases (FR-14).
- **Missing and no value.** Samples that lack an input of the expression,
  or whose inputs do not fit it, get no frame and are counted in the
  `excluded` of their source (`missing`, `errors`, `first_error`). Samples
  for which the expression has **no value** (FR-12a) are kept; a reduce
  counts them in `n_no_value`.
- **Size.** A source reads at most 2,000,000 samples; narrow its filter
  otherwise (`422 validation_failed`).

The built-in charts keep the rules of the analysis views by how they are
built: samples of different runs are never pooled (FR-16), a changed
scenario version is another case, and every aggregate has `n` and
`n_no_value`. Their aggregates are those of a reduce node:

| Column | Meaning |
|---|---|
| `a.n` | Samples with a value |
| `a.n_no_value` | Samples without a value; not part of the statistics below |
| `a.mean`, `a.median`, `a.min`, `a.max` | |
| `a.stddev` | Sample standard deviation (n − 1) |
| `a.p5`, `a.p25`, `a.p75`, `a.p95` | Percentiles, linearly interpolated |
| `a.ci_low`, `a.ci_high` | Confidence interval of the mean (Student's t) at `confidence` |

A statistic that cannot be computed has no value (`null`), e.g. without
samples with a value, or the standard deviation and interval with fewer
than two. For other percentiles or statistics, duplicate a built-in chart
in the web UI and change its reduce node, or run a spec of your own.

## Run a built-in chart

```http
POST /api/v1/charts/{name}/run
```

`name` is `trends`, `compare` or `series`; the variables of each are
listed under [built-in charts](charts.md#built-in-charts). The answer is
the NDJSON stream of [run a chart](charts.md#run-a-chart): `start`,
`progress`, one `result` with the tree of the visualization, and `done`
(or `error`). `GET /api/v1/charts/{name}` returns the spec.

```bash
curl -sN -X POST "$TR_URL/api/v1/charts/trends/run" \
  -H "Authorization: Bearer $TR_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"variables": {
        "metric": "load_time",
        "filter": {"sut_branch": "main", "scenario": "load-model", "client_device": "pixel-8-lab-1"}
      }}'
```

With `"format": "csv"` (or `json`, `parquet`) the same request returns the
points as a file instead, one row per point with every attribute and
column ([export](charts.md#export)):

```bash
curl -s -X POST "$TR_URL/api/v1/charts/compare/run" \
  -H "Authorization: Bearer $TR_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"variables": {"metric": "load_time", "along": ["device.name"],
                    "filter": {"run_id": ["0f8b6f2e-4d1a-4c3e-9a57-2b8f3c1d9e02"]},
                    "reference": {"run_id": ["0f8b6f2e-4d1a-4c3e-9a57-2b8f3c1d9e02"],
                                  "client_device": "pixel-8-lab-1"}},
       "format": "csv"}' -o compare.csv
```

The MCP server runs them with the tool `run_chart` (`chart_id`: the name,
`variables`); it returns the samples each source selected and the tree.

## From the analysis endpoints to charts

| Removed | Use instead |
|---|---|
| `POST /analysis/aggregates` | `trends`: one point per run on each line of a case and device, with the statistics `a.*` |
| `POST /analysis/trend` | `trends`, narrowed to the case and device |
| `POST /analysis/compare` | `compare` |
| `POST /analysis/series/overlay` | `series` with `split: ["sample.id"]`; without a grid, a spec of your own |
| `POST /analysis/series/aggregate` | `series` |
| `POST /analysis/export` | `level: aggregates`: `trends` with `format`. `level: samples`: a spec of a source and a table, with `format` |
| MCP `aggregates`, `trend`, `compare` | MCP `run_chart` with `chart_id` `trends` or `compare` |

The answer is a tree of frames instead of a response of its own: the
attributes of the run (`run.id`, `run.started_at`, `sut.commit`, ...), the
case (`scenario.name`, `scenario.version`, `param.<name>`, `asset.<name>`)
and the device (`device.name`, `device.details`) are attributes of the
frames, groups and points; the numbers are their columns. Fields of the old
requests that are not listed below have no counterpart: `percentiles` (the
built-in charts have `p5`, `p25`, `p75`, `p95`, and `series` the 25th,
50th and 75th), `order_by: started_at` (the default order of `trends`),
`values` and `max_series`. Narrow the filter, or change a copy of the
chart.

### Aggregates

| `/analysis/aggregates` | `trends` |
|---|---|
| `filter`, `metric`, `unit`, `include_warmup`, `confidence` | The variables of the same names |
| `groups[]` | The points: one per run on the line of each case and device |
| `groups[].stats` | The columns `a.n`, `a.n_no_value`, `a.mean`, ... |
| `groups[].run`, `.case`, `.client_device` | The attributes `run.*`, `sut.*`, `scenario.*`, `param.*`, `asset.*`, `device.name` |
| `excluded` | `excluded.runs` of the result (`runs` is the id of the source) |

### Trend

| `/analysis/trend` | `trends` |
|---|---|
| `test_case_id` | `filter`: `scenario`, `asset` and `param` of the case. A changed scenario version is a line of its own |
| `client_device` | `filter.client_device` |
| `metric`, `unit`, `include_warmup`, `confidence`, `filter` | The variables of the same names |
| `order_by: sut_version` | `x: "sut.commit"` (or another `sut.*` attribute) |
| `reference_run_id` | `reference_run: ["<run id>"]` |
| `points[].stats` | The columns `a.*` |
| `points[].relative_to_reference` | The column `relative` (and the band `relative_low`, `relative_high`); draw it with `y`, `low` and `high` |
| `points[].markers` | The marks of the line: where `sut.id`, `environment.id` or `device.details` changes |
| `annotations` | `annotations` of the result |

### Compare

| `/analysis/compare` | `compare` |
|---|---|
| `dimension: run` | `along: ["run.id"]` (the default) |
| `dimension: client_device` | `along: ["device.name"]` |
| `dimension: parameters`, `parameters: ["codec"]` | `along: ["param.codec"]` |
| `exclude_from_key: ["preset"]` | `exclude: ["param.preset"]` |
| `reference` | `reference`: a run filter that repeats the fields of `filter` and adds the compared value: `{"run_id": [...]}`, `{"client_device": "pixel-8"}` or `{"param": ["codec=h264"]}`. It has no default: the old default, the first value, must be named, or the run is a `422 invalid_chart` |
| `metric`, `unit`, `include_warmup`, `confidence`, `filter` | The variables of the same names |
| `row` events | The groups of the result: one per case and device |
| `cells[].runs[]` | The points of a column, one per run in time order, with the columns `a.*` |
| `cells[].difference` | The columns `difference`, `relative` and `ratio` of the latest run of a column |
| `sut_version_differs`, `shared_environment_differs` | `sut.id` and `environment.id` against the reference's `b.sut.id` and `b.environment.id` |

The stream of the chart run replaces the comparison's own stream; the MCP
tool `run_chart` collects it into one result, as the `compare` tool did.

### Series overlay and aggregate

| `/analysis/series/*` | `series` |
|---|---|
| `metric`, `unit`, `x_unit`, `include_warmup`, `filter` | The variables of the same names |
| `grid.points`, `grid.from`, `grid.to` | `points`, `from`, `to` |
| `interp` | `interp` |
| `/series/aggregate` | `split: ["run.id"]` (the default): a line per run, case and device with `p50`, the band `p25` to `p75`, and `n` |
| `/series/overlay` with a grid | `split: ["sample.id"]`: a line per sample; `p50` is its value |

The overlay without a grid drew each series as it was measured. A spec of
a source and a line does that; `max_points` of the run downsamples it for
display:

```json
{
  "format": 1,
  "nodes": [
    {"id": "runs", "type": "source", "metric": "series.fps",
     "filter": {"run_id": ["0f8b6f2e-4d1a-4c3e-9a57-2b8f3c1d9e01"]}},
    {"id": "chart", "type": "line", "input": "runs", "x": "x", "y": "y"}
  ]
}
```

### Export

`level: aggregates` is the export of `trends` (`"format": "csv"` on its
run). `level: samples` is the export of a source with a table:

```bash
curl -s -X POST "$TR_URL/api/v1/charts/run" \
  -H "Authorization: Bearer $TR_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"spec": {"format": 1, "nodes": [
        {"id": "runs", "type": "source", "metric": "load_time",
         "filter": {"run_id": ["0f8b6f2e-4d1a-4c3e-9a57-2b8f3c1d9e01"]}},
        {"id": "chart", "type": "table", "input": "runs", "columns": ["y"]}]},
       "format": "csv"}' -o load_time.csv
```

Each row is a sample with its attributes (`run.id`, `sample.id`,
`sample.repetition`, `param.*`, ...) and `y`, its value; an empty cell is
no value. The columns are named after the attributes, not after the old
export's columns.
