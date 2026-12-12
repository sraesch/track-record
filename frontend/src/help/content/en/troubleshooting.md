---
order: 85
---

# Troubleshooting

When something looks wrong, find what you see below. Each answer says
what usually causes it and links to the page that explains it in full.

## Runs

### A run is not in the list

- **It is invalid.** The list shows only valid runs by default. Choose
  **All** above the list to see invalid ones too (see
  [Valid and invalid runs](runs/index.md#valid-and-invalid-runs)).
- **A filter hides it.** Every filter above the list must hold. Click
  **Clear filters** to see all runs (see
  [Filter the list](runs/index.md#filter-the-list)).
- **It started long ago.** The list is ordered by the start the harness
  measured, not by when it uploaded: a run imported today with a start
  last month is listed last month. Use **Started from** and **Started
  until** to find it.
- **It never arrived.** If the harness's uploads were refused, there is
  no run. See [The harness's uploads are refused](#the-harnesss-uploads-are-refused).

### A run says Running or Aborted

A run is **Running** while the harness uploads. If the harness uploads
nothing for a while (one hour unless your server is set up otherwise) and
does not close the run, Track Record ends it as **Aborted**, for example
after a crash. What was uploaded before is kept, and an aborted run counts
in analysis like a completed one. To leave it out, [mark it
invalid](runs/run.md#mark-a-run-invalid). See [Status](runs/index.md#status).

### The harness's uploads are refused

The REST API answers with an error code; the harness's log should show
it.

| Answer | Cause | What to do |
|---|---|---|
| `401 unauthorized` | No token, or one that does not exist or was revoked. | [Create a token](api-tokens.md#create-a-token) and give the harness its secret. |
| `403 forbidden` | The token's scope does not allow uploads: `this endpoint needs a token with scope Write`. | Uploads need a **Write** token (see [Scopes](api-tokens.md#scopes)). |
| `409 conflict` | An upload reused the ID of a stored run, case execution, sample or series with other content. Stored results never change. | Give new results new IDs. A retry with the same content succeeds. |
| `409 metric_definition_conflict` | The upload sends a metric with another unit or value type than the stored metric, for example after someone changed it in the web UI. | Let the harness send the metric's current definition (see [Where metrics come from](metrics.md#where-metrics-come-from)). |
| `409 run_not_running` | A new case execution for a run that is already closed or aborted. | Upload a new run; only [corrections](../../../../../docs/rest/ingestion.md#corrections) can be added to a finished run. |

How to connect the harness is in [Getting started](getting-started.md#connect-the-benchmark-harness);
every endpoint and its answers are in [Ingestion](../../../../../docs/rest/ingestion.md).

## Trends, Compare and Series

### A run is missing from a trend

Go through these in order:

1. **Is the run invalid?** Analysis leaves invalid runs out unless you
   choose **Invalid** or **All** under **Validity** in **filter**.
2. **Does the filter find it?** **Latest runs**, **Started within days**
   and **Since the SUT tag** follow new runs, so an older run drops out.
   **Client device** is the name after [aliases](aliases.md): once a
   device has an alias, its uploaded name no longer matches. See
   [Pick the runs](built-in-charts/index.md#pick-the-runs).
3. **Is it on another line?** A new version of the scenario starts a new
   line (see the next question).
4. **Did the run measure the metric?** A sample without the metric, such
   as a load time where loading never finished, gives no point. The run
   is missing where none of its samples has the metric (see
   [Samples without a value](charts/nodes/source.md#samples-without-a-value)).
5. **Are all its samples warmup?** Warmup samples are left out unless
   **include_warmup** is on.

### A trend is split into two lines

A trend follows one case on one client device. A line ends and another
starts when either changes:

- **The scenario got a new version.** Results of another
  [scenario version](suites-and-scenarios.md#versions) are another case
  and never continue the old line. This is on purpose: the numbers are no
  longer comparable.
- **The device or a parameter was uploaded under another name**, such as
  `pixel8-lab1` instead of `pixel-8-lab-1`. An [alias](aliases.md#add-an-alias)
  joins them, for all results, old and new.

A changed operating system or driver does not split a trend; the line
marks where it changed (see [Marks and annotations](built-in-charts/trends.md#marks-and-annotations)).

### Compare does not run

- `Enter a value for reference above and Apply to run the chart.`:
  Compare needs a **reference**, a run filter of its own.
- `node "pairs": input b has two frames with the key …`: the reference
  finds more than one compared value for a row, such as every device when
  you compare along `device.name`. Add the compared value to the
  reference.

See [The reference](built-in-charts/compare.md#the-reference).

## Values

### A value says no value or not computable

A [derived metric](derived-metrics.md) can have
[no value](glossary.md#no-value) for a sample, for example the time until
a threshold that was never reached. That is a result, not missing data:
analysis shows it, counts it as `n_no_value`, and computes nothing from
it, so a difference to it is **not computable** instead of 0. See
[No value and missing](derived-metrics.md#no-value-and-missing).

### Fewer samples than expected

Look at **n** next to a statistic:

- **Missing inputs.** A sample that lacks an input of the metric's
  expression is left out. When a chart runs, it says how many samples
  each source left out and why.
- **Warmup samples** are left out unless you include them (see
  [Include warmup samples](charts/nodes/source.md#include-warmup-samples)).
- **Invalid runs** are left out with all their samples.

## Your charts

### A chart cannot be saved or does not run

The bar at the top of the editor says where the chart stands:

- `the graph is not complete`: something every chart needs is missing,
  such as a visualization or a node's input. Such a chart cannot be
  saved.
- `the chart can be saved but not run`: a setting does not fit, such as
  an expression with a mistake or a column the input does not have. A
  later change to a metric can cause this in a saved chart too.

The problems are shown under their settings (see
[Problems](charts/editor.md#problems)). Problems with variables, such as
`there is no variable "device"`, are in
[Variables](charts/variables.md#problems).

A chart with a variable that has no default runs only once you give it a
value: on the chart's page, in the preview under **Values for the
preview**, or on a dashboard (see
[When values do not fit](dashboards.md#when-values-do-not-fit)).

### A chart is too large

A source reads at most 2,000,000 samples, and all sources of a chart
together stay within a budget of points (10 million by default). Narrow
the run filter, or reduce long series in the metric, such as
`mean(series.fps)` instead of `series.fps`. See
[Limits](charts/nodes/source.md#limits).

## Definitions

### A metric or derived metric cannot be deleted

A metric with results stays until all runs with results for it are
deleted. Neither a metric nor a derived metric can be deleted while a
derived metric, a saved chart or a dashboard uses it; the dialog names
them. See [Delete a metric](metrics.md#delete-a-metric) and
[Delete a derived metric](derived-metrics.md#delete-a-derived-metric).

### Uploads fail after a metric was changed

Uploads never change a metric. After you change its unit or value type
in the web UI, an upload that still sends the old definition is refused
with `409 metric_definition_conflict`. Let the harness send the new one;
it can read the current definitions from the REST API (see
[Metric definitions in uploads](../../../../../docs/rest/ingestion.md#metric-definitions-in-uploads)).

## Next steps

- [Getting started](getting-started.md): a first tour of the app.
- [Glossary](glossary.md): the words used here.
