---
order: 10
---

# Reduce

A reduce node computes statistics. It turns **every
[frame](../../glossary.md#frame) into one point** that holds functions of
the frame's values, such as the mean or a percentile, and collects the
points of each innermost [group](../groups-and-levels.md) into **one new
frame**. It takes one input; the innermost level of groups disappears.

Two things decide what a reduce computes:

- **Which values go into one statistic:** the points of one frame. A frame
  of a series gives the mean of that series; a frame of one load time gives
  that load time. To compute over several samples, join them into one frame
  first with [Concatenate](concatenate.md).
- **Which statistics end up in one frame:** the frames of one innermost
  group. Each becomes one point of the new frame, so a line or a bar chart
  can draw them side by side.

## Add a reduce

Click **Reduce** under **Add node**, or drag it onto the canvas, and
connect the node whose frames it should summarize. A new reduce computes
the **mean**.

A reduce usually comes after a group and a concatenate. The chart on this
page shows the mean load time of each pipeline and bandwidth with its
confidence interval, from the smaller model on `pixel-8-lab-1`:

| Node | Gives |
|---|---|
| Source `loads` (`load_time`) | One frame per sample, with one point. |
| Group `by_bandwidth` (`param.bandwidth`) | One group per bandwidth. |
| Group `by_pipeline` (`param.pipeline`) | In each, one group per pipeline. |
| Concatenate `samples` | The samples of each pipeline and bandwidth as one frame. The level of the pipelines is gone. |
| Reduce `stats` (`mean`, `ci_low`, `ci_high`) | Per bandwidth, one frame with one point per pipeline. The level of the bandwidths is gone. |
| Bar chart (category `param.pipeline`, value `mean`, error `ci_low` to `ci_high`) | One bar per point, one color per frame. |

![A bar chart of the mean of load_time per param.pipeline, draco and meshopt, with a blue bar for param.bandwidth: 20 Mbit/s and an orange bar for 100 Mbit/s each, and error bars from ci_low to ci_high](images/reduce-bar.png)

The built-in trend works the same way, with a group per run instead of the
pipeline, so that each point of a line is the mean of one run.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose frames it summarizes. |
| **Column** | no | The column the functions are computed over. By default the only column that is not `x` or a count. |
| **Functions** | no | The statistics to compute; each adds a column of its name. |
| **Confidence** | no | The confidence level of `ci_low` and `ci_high`, 0.95 by default. |

On the canvas, all three are in the section **Statistics**, which opens
with a click.

![The settings Column (empty, "By default the only column that is not x or a count."), Functions with mean, ci_low and ci_high, each with "Adds the column …", the button Add function, and Confidence (empty)](images/reduce-statistics.png)

### Column

Leave it empty for the usual case: a source gives the column `y` (and `x`
for a series), so the reduce takes `y`. Name a column when there is more
than one candidate, for example after a reduce or a [Combine](combine.md):
reducing frames with the columns `mean`, `max`, `n` and `n_no_value` again
is a problem, "the frames have the columns mean, max, n, n_no_value: name
one in column". A column that the frames do not have is a problem too.

You can also name `x`, for example to get the last x of each series with
`max`.

### Functions

Each function adds one column, named after it:

| Function | Column | Result |
|---|---|---|
| `mean` | `mean` | The arithmetic mean. |
| `median` | `median` | The middle value. |
| `min`, `max` | `min`, `max` | The smallest and the largest value. |
| `sum` | `sum` | The sum. |
| `stddev` | `stddev` | The sample standard deviation. |
| `percentile` | `p95`, `p99`, … | The percentile **p** (95 when you add it), linearly interpolated. |
| `ci_low`, `ci_high` | `ci_low`, `ci_high` | The bounds of the confidence interval of the mean (Student's t), at the **Confidence** level. |
| `geomean` | `geomean` | The geometric mean. |
| `first`, `last` | `first`, `last` | The first and the last value. |
| `count` | `count` | The number of values with a value, as `n`. |

Choose a function in each row; **Add function** adds one, **×** removes it.
For `percentile`, a field for **p** appears next to it. Two functions that
give the same column, such as `mean` twice, are a problem.

The results keep the unit of the column, here seconds. The counts have no
unit. If the frames of a group have the column in different units of the
same kind, the values are converted to the unit of the first frame.

### Counts and no value

Every reduce adds two columns, whatever the functions:

- `n`: the number of points with a value.
- `n_no_value`: the number of points without one.

A point can have [**no value**](../../glossary.md#no-value), for example a derived metric such as
`derived.time_to_full` for a load that never finished. Such points are left
out of the functions and counted in `n_no_value`; they are never computed
with. So a mean always says how many values it is based on.

A function can have no result of its own: the standard deviation and the
confidence interval of a single value, the sum or mean of no values, or the
geometric mean of a negative value. It then gives no value, which the
preview shows as `—`.

### Confidence

The level of the confidence interval of `ci_low` and `ci_high`, between 0
and 1. Leave it empty for 0.95. It changes nothing else.

## What a reduce produces

Select the reduce to see its result in the **Preview**. In the chart
above it gives 2 frames, one per bandwidth, each with one point per
pipeline:

![The preview of the reduce stats: Partial, 2 frames; frame 1 with 2 points, its attributes such as param.bandwidth 20 Mbit/s, and a table with the columns mean s, ci_low s, ci_high s, n, n_no_value and case_execution.id](images/reduce-preview.png)

- The **columns** are the functions, then `n` and `n_no_value`.
- The new frame keeps the **attributes that all its frames share**, here
  the run, the device and `param.bandwidth`.
- Each **point** keeps the attributes in which its frame differed from the
  others, here `param.pipeline` and the case execution. That is why
  `param.pipeline` can be the category of the bar chart, and why
  `run.started_at` can be the x of a trend.

The points come in the order of the frames they summarize.

### One point per sample

Without a group and a concatenate, a reduce summarizes each frame on its
own. On a series that gives one statistic per sample: here the mean and the
highest frame rate of each of the 12 series, in one frame.

![The preview of a reduce of series.fps: 1 frame with 12 points and the columns mean fps, max fps, n and n_no_value, each point with its case execution and bandwidth](images/reduce-per-sample.png)

> **Tip:** For one number per sample, a function in the source's metric,
> such as `mean(series.fps)`, is cheaper than a reduce: the source then
> never loads the whole series into the chart.

On frames with one point, such as load times, a reduce without a
concatenate gives each value back as its own mean, with `n` 1. If the
means look like the raw values, add a [Concatenate](concatenate.md) before
the reduce.

### After a match

The groups of a [Match](match.md) hold frames of different inputs; a reduce
directly on them is a problem of the node that asks you to combine them
first. A [Group](group.md) after the match, then a reduce, works: each
input's frames are reduced on their own.

## Use variables

**Column** can be a variable of the type **attribute**, and
**Confidence** one of the type number. Turn on the **Variable** switch next
to the setting and choose the variable. The functions take no variable.
See [Variables](../variables.md).

## In the chart's JSON

A function is a name, or an object with a parameter for `percentile`:

```json
{
  "id": "stats",
  "type": "reduce",
  "input": "samples",
  "functions": ["mean", "ci_low", "ci_high", {"function": "percentile", "p": 95}],
  "confidence": 0.99
}
```

A reduce without `functions` in the JSON adds only `n` and `n_no_value`.

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Bar chart](bar.md) and [Line chart](line.md) draw the statistics, with
  error bars or bands from `ci_low` and `ci_high`.
- [Combine](combine.md) relates the statistics of two inputs, for example
  the change of the mean against a reference run.
- A [Table](table.md) lists the statistics, one row per point.
- [Select latest](select-latest.md#target) on **Points** keeps the latest
  runs after a reduce across runs.
- [Groups and levels](../groups-and-levels.md#merging-works-per-innermost-group)
  explains which frames are merged together.
