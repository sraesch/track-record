---
order: 1
---

# Source

A source is where every chart starts. It reads the stored results and turns
them into [**frames**](../../glossary.md#frame) that the other nodes arrange, merge and draw. It has no
input: it is always the first node of a chain.

A source answers two questions:

- **Which samples?** The **run filter** picks runs, and within them the case
  executions and their [samples](../../glossary.md#sample).
- **Which value?** The **metric** is an expression that is evaluated on each
  of these samples.

The result is **one [frame](../../glossary.md#frame) per [sample](../../glossary.md#sample)**. A [metric](../../glossary.md#metric) with one value per sample
(such as `load_time`) gives frames with one point each. A series (such as
`series.fps`) gives frames with one point per value of the series.

![The chart editor with a source "loads" selected: the node list on the left, the graph in the middle with the source and its settings, the preview below it, and the settings of the source on the right](images/source-editor.png)

## Add a source

In the chart editor, click **Source** under **Add node** in the list on the
left, or drag it onto the canvas. A new source reads the latest 10 runs and
has no metric yet, so the node shows a problem until you enter one.

![The Add node list with the Source type at the top](images/source-add.png)

A chart can have up to **8 sources**, for example two metrics that you want
to compare, or a second source that reads a reference run. Each source is
read on its own; nodes such as [Match](match.md) relate their frames.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. Nodes that read it follow when you rename it. It also becomes the attribute `source` of every frame. |
| **Metric** | yes | The value to read from each sample: an expression of [metrics](../../glossary.md#metric). |
| **Run filter** | no | Which runs, case executions and samples to read. Without any condition, every valid run. |
| **Include warmup samples** | no | Also reads the warmup samples, which are left out by default. |
| **Unit** | no | Converts the values to this unit. Empty keeps the unit of the metric. |
| **Unit of x** | no | For a series: converts its x values to this unit. Empty keeps the unit of the series. |

The settings are on the **Node** tab on the right, and on the node itself
on the canvas: the metric always, the run filter and **Include warmup
samples** in the section **Runs**, and the units in the section **Units**,
which opens with a click. On the canvas, the pencil next to a setting
opens it in a dialog.

Every setting except the id has a **Variable** switch. With it, the chart
gets the value when it runs instead of storing it (see
[Variables](#use-variables)).

### Metric

The metric is an expression of stored [metrics](../../glossary.md#metric) in the
[expression language](../../expression-language.md), the same as of
[derived metrics](../../derived-metrics.md).
It is evaluated **within
one sample**: it can combine the measurements and series of that sample, but
never values of other samples or runs. Typical metrics:

| Expression | Result per sample |
|---|---|
| `load_time` | One value: the measured load time. |
| `series.fps` | The whole series: one point per value, with the columns `x` and `y`. |
| `max(series.fps)` | One value: the highest frame rate of the series. |
| `bytes_transferred / load_time` | One value computed from two measurements. |
| `derived.steady_fps` | One value: a [derived metric](../../derived-metrics.md), by its name. |

While you type, the field suggests what fits at the cursor, grouped into
series, metrics, derived metrics and functions, with the unit of each name.
The selected one is described next to the list. Pick one with the arrow
keys and Enter: a series is inserted with `series.`, a derived metric with
`derived.`. The suggestions also open when you click into the empty field,
and **Ctrl+Space** opens them anywhere. Point at a name or function in the
expression to see what it is.

![The Metric field with "load_t" typed and the suggestions load_time and load_complete](images/source-metric.png)

**Reference**, above the field, opens a panel beside it with everything an
expression can use: the metrics, series and derived metrics that exist with
their units, the functions and the syntax. Search it, and click an entry to
insert it at the cursor.

The server checks the expression while you type. A name that does not
exist, a syntax error or units that do not fit are underlined, and the
problem is shown below the field. A metric that is stored as a series but
written without `series.` gets a button that fixes it. The chart can still
be saved with a problem, but it cannot run until you fix it.

![The Metric field with the misspelled name load_tme, underlined in red, and the problem "unknown metric load_tme"](images/source-metric-problem.png)

> **Tip:** A long series costs memory in every node that reads it. If the
> chart only needs one number per sample, reduce the series in the metric
> (`max(series.fps)`, `mean(series.fps)`) instead of in a later node.

### Run filter

The run filter is a list of **conditions**. A run, and a sample in it, is
read only if it meets **all** of them, as in the filters of the
[run list](../../runs/index.md#filter-the-list). Choose a field under
**Add a condition** to add one, and remove it again with **×**.

![The run filter of the source with four conditions: Latest runs 10, Suite streaming-nightly, Triggered by Nightly and Client device pixel-8-lab-1](images/source-run-filter.png)

Text fields suggest the values that exist in the stored results, such as the
names of suites, branches and devices. The list under **Add a condition**
only offers the fields that are not used yet.

![The list of fields under Add a condition, opened](images/source-run-filter-fields.png)

#### Fields of the run filter

**What was tested**

| Field | Reads |
|---|---|
| **Suite** | Runs of the suite with this name. |
| **Scenario** | Case executions of the [scenario](../../suites-and-scenarios.md) with this name. All its [versions](../../suites-and-scenarios.md#versions) match; group by `case` or `scenario.version` to keep them apart. |
| **Asset** | Case executions that use the asset with this name. |
| **Parameters (name=value)** | Case executions whose parameter has this value, for example `bandwidth=20`. The value keeps its type: `bandwidth=20` is a number, `mode="20"` a text, and `pipeline=draco` a text too. Add several to require all of them. Aliases apply. |
| **Metric** | Case executions in which this [metric](../../glossary.md#metric) was measured. |
| **Client device** | Case executions on the device with this name, after aliases. |

**Which version of the system under test**

| Field | Reads |
|---|---|
| **Branch** | Runs of SUT versions built from this branch. |
| **Commit** | Runs of SUT versions built from this commit. |
| **SUT tag** | Runs of the SUT version with this tag, such as a release. |
| **Build configuration** | Runs of SUT versions with this build configuration, such as `release`. |
| **Shared environment** | Runs in the shared environment with this id. |

**When**

| Field | Reads |
|---|---|
| **Latest runs** | Of the runs that meet all other conditions, the N with the latest start. |
| **Started within days** | Runs that started in the last N days, counted from the moment the chart runs. |
| **Started after** | Runs that started at or after this time. |
| **Started before** | Runs that started before this time. |
| **Since the run tagged** | Runs that started at or after the earliest run with this tag. That run is looked up among all runs, whatever the other conditions say. |
| **Since the SUT tag** | Runs that started at or after the earliest run of a SUT version with this tag, for example since release `v1.5.0`. |

All times are the **measured** start of a run, as the harness reported it,
not the time the results were uploaded.

**How the run went**

| Field | Reads |
|---|---|
| **Status** | Runs with one of these statuses: running, completed, failed, aborted. |
| **Triggered by** | Runs triggered this way: nightly, manual or CI. |
| **Tags** | Runs that have all of these tags. |
| **Validity** | Valid runs (the default), invalid runs, or all runs. |
| **Run IDs** | Exactly these runs. |

#### Relative selections follow new runs

**Latest runs**, **Started within days**, **Since the run tagged** and
**Since the SUT tag** are relative: a saved chart reads newer runs as they
arrive, without being changed. **Latest runs** counts only the runs that
meet the other conditions, so the source in the screenshots above reads the
10 latest nightly runs of `streaming-nightly` on `pixel-8-lab-1`.

> **Tip:** Runs that did not measure the metric still count for **Latest
> runs**. Add the condition **Metric** with the same name to count only the
> runs that have it.

#### What is never read

- **Invalid runs**, unless **Validity** says otherwise.
- **Warmup samples**, unless **Include warmup samples** is on.
- **Corrected case executions**: when a case execution was measured again,
  only the latest measurement counts.

Device names and parameter values are read **after
[aliases](../../aliases.md)**, so a renamed device is one device in the
chart.

### Unit and unit of x

**Unit** converts the values of the [metric](../../glossary.md#metric), for example from seconds to
milliseconds. **Unit of x** does the same for the x values of a series.
Both only convert between units of the
[catalogue](../../metrics.md#the-unit-catalogue) that measure the same
thing; a unit that does not fit is a problem of the node. Leave them empty
to keep the units of the metric.

![The settings Include warmup samples off, Unit with ms and Unit of x empty](images/source-units.png)

The preview shows the unit next to each column: here `y ms` instead of
`y s`.

![The preview of the source with Frame 1 open, its attributes closed and its one point under the column "y ms": 32,649](images/source-preview-unit.png)

**Unit of x** only applies to series. A metric with one value per sample
has no x, and setting a unit of x for it is a problem.

### Include warmup samples

Warmup [samples](../../glossary.md#sample) are repetitions that the harness marks as warmup, for
example a first repetition that fills caches. They are left out by
default so that they do not distort statistics. Turn this on to read them
too; the attribute `sample.warmup` tells them apart.

## What a source produces

Select the source to see its result in the **Preview** below the graph. The
preview reads all runs of the source's filter.

![The preview of the source: Shared by all 203 frames with 14 attributes, then Frame 1 open with its 14 attributes, such as param.bandwidth 20 Mbit/s and run.started_at, and its one point, y 32.649 s, then Frame 2 and Frame 3 closed](images/source-preview.png)

The preview is a tree: groups by their key, then the frames, each named
by the attributes that set it apart from the others (`run.id: …`). The
first path is open; click a row or use the arrow keys to open and close
the others. Attributes that all frames share are shown once, under
**Shared by all … frames**, and not again in each frame. The preview loads
only what is open and in view: a long list fills in as you scroll, and the
points of a frame load when you open them.

For each [frame](../../glossary.md#frame), the preview shows its **attributes** and its **points**:

- **Attributes** describe where the frame comes from: the run (`run.id`,
  `run.started_at`, `run.tags`, …), the system under test (`sut.branch`,
  `sut.commit`, …), the case (`scenario.name`, `scenario.version`,
  `asset.<name>`, `param.<name>`), the device (`device.name`,
  `device.details`), the sample (`sample.repetition`, `sample.warmup`, …)
  and the source itself (`source`, `metric`). Later nodes filter, group,
  sort and match by them, and charts use them as axes.
- **Points** hold the values. A metric with one value per sample has one
  point with the column `y`. A series has one point per value with the
  columns `x` and `y`.

![The preview of a source with the metric series.fps: Shared by all 240 frames, then Frame 1 with 161 points under the columns "x s" and "y fps", from 0 s on](images/source-preview-series.png)

The frames come in the order of the runs' measured start, then by run, case
execution and repetition.

### Samples without a value

Not every sample has every [metric](../../glossary.md#metric). In the example above, the same 10 runs give
240 frames for `series.fps` but only 203 for `load_time`: the load time was
not measured where loading did not finish.

- A sample that **lacks an input** of the expression, or whose inputs do
  not fit it, gives **no frame**. When the chart runs, it tells you how many
  samples each source left out and why.
- A derived metric can have **no value** on purpose (see
  [No value, missing and errors](../../expression-language.md#no-value-missing-and-errors)), for example the time
  until a threshold that was never reached. Such a sample still gives a
  frame: one point with no value, or a series without points. No value is
  not missing data; later nodes count it.

## Use variables

A variable lets the person who looks at the chart choose a value, for
example the device, without changing the chart. Define it on the
**Variables** tab of the settings, with a name, a type and an optional
default.

![The Variables tab with a variable "device" of type text and the default pixel-8-lab-1](images/source-variables-tab.png)

Then turn on the **Variable** switch of a setting or of a single condition
and choose the variable. Only variables of a fitting type are offered: text
for a client device, a number for **Latest runs**, a metric for **Metric**.

![The run filter with the condition Client device switched to the variable "device"](images/source-variable.png)

The switch next to **Run filter** itself replaces the whole filter with a
variable of the type run filter. Use it when the viewer should be able to
choose any combination of conditions.

When the chart is shown, its variables appear above it, and the values you
choose are kept in the address, so a link shows the chart with the same
values. See [Variables](../variables.md) for details.

## Limits

- A source reads at most **2,000,000 samples**. If the filter selects more,
  the chart does not run and asks you to narrow the filter.
- All points that the sources of one chart read count toward a budget of
  the server (10 million points by default). Reduce long series in the
  metric to stay below it.
- All sources of a chart read the same moment of the data, so results that
  arrive while the chart runs do not mix into it.

## In the chart's JSON

**Edit as JSON** shows the spec as the server reads it. The source of the
screenshots, with the device as a variable, looks like this:

```json
{
  "id": "loads",
  "type": "source",
  "metric": "load_time",
  "filter": {
    "latest_runs": 10,
    "suite": "streaming-nightly",
    "triggered_by": "nightly",
    "client_device": { "var": "device" }
  }
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#sources)
describes the JSON of all sources, as the server, the REST API and MCP read it.

## Next steps

- [Filter](filter.md) keeps only some frames or points, for example one
  bandwidth.
- [Derive](derive.md) computes a new attribute from parameters, for
  example the area of a viewport from its width and height.
- [Select latest](select-latest.md) keeps the frames of the latest runs in
  each group.
- [Group](group.md) splits the frames, for example by case and device, to
  get one line per group.
- [Reduce](reduce.md) turns the samples of each group into statistics such
  as the mean.
- [Match](match.md) pairs the frames of two sources, for example to compare
  against a reference run.
