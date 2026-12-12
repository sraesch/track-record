---
order: 13
---

# Line chart

A line chart draws **one line per [frame](../../glossary.md#frame)**: the
points of the frame, joined in their order. Use it for what changes along
an axis: a series over time, a trend over runs, a value over a parameter.
It can draw a **band** around each line, mark where the system under test
or the environment **changed**, and show the **annotations** of the runs
and the **attachments** of the samples, such as screenshots.

![A line chart of the median of series.loaded over time: a blue line for param.pipeline: draco and an orange one for meshopt, rising from 0 to 100 % within 40 seconds, each in a light band of its color from the slowest to the fastest sample](images/line-chart.png)

## Add a line chart

Click **Line chart** under **Add node**, or drag it onto the canvas, and
connect the node whose result it should draw. A line chart is the end of
the chart: nothing reads it.

A line needs frames whose points lie along x. Two shapes are typical:

- **A series per sample**, from a source of a series such as
  `series.fps`: x is the column `x`, y the column `y`. To draw a median
  instead of every sample, put the frames on one grid with
  [Resample](resample.md) and [Combine](combine.md) them.
- **A trend over runs**: [Group](group.md) by what makes a line (case and
  device) and by run, [Concatenate](concatenate.md) the samples of each
  run and [Reduce](reduce.md) them: one frame per line with one point per
  run. x is then an attribute such as `run.started_at`.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **x** | yes | The position along the x-axis: a column or an attribute. |
| **y** | yes | The height: a column. |
| **Low**, **High** | no | Columns for a band from low to high around each line, for example a confidence interval. |
| **Mark changes of** | no | Attributes whose changes from one point to the next are marked. |
| **Show annotations** | no | Shows the annotations of the runs, test cases and time the line covers. |
| **Show attachments** | no | Marks the files of each sample, such as screenshots, where they belong on x. |
| **Group levels** | no | What the group levels become: panels, colors. See [Visualizations](../visualizations.md). |
| **Axes** | no | Unit and log scale of x and y. See [Visualizations](../visualizations.md). |

On the canvas, the node shows **x** and **y**; the other settings are in
the sections **Error band**, **Marks** and **Layout**, which open with a
click.

### x and y

![The settings x with x, y with median, Low with min and High with max](images/line-settings.png)

**x** takes a column or an attribute. Its values decide the axis: numbers
(the column `x` of a series, `param.bandwidth`), times
(`run.started_at`) or categories (`sut.tag`, `device.name`), as described
in [Axes](../visualizations.md).

**y** takes a column, usually `y` of a source or a statistic of a
[Reduce](reduce.md) such as `mean`.

The line joins the points in the order the frame has them. Sources give
series in the order of x and runs in the order of their start; after
other nodes, put a [Sort](sort.md) of the points before the chart if the
order is not that of x.

### Low and High

With both **Low** and **High**, each line gets a band in a light shade of
its color, from low to high at each point. The band needs both: with only
one of them, no band is drawn. Typical pairs are `ci_low` and `ci_high`
(the confidence interval of a mean), `p25` and `p75` of a reduce, or
`min` and `max` of a combine, as in the picture above.

Low and high are drawn on the axis of y, so their units must convert to
the unit of y. Where one of them has no value, the band has a gap.

### Mark changes of

**Mark changes of** is a list of attributes. Where one of them has another
value than at the previous point of the same line, the chart draws a
dashed vertical line, labelled with what changed, for example
`sut.id changed` or `sut.id, environment.id changed`. Type a name and
press Enter or **+** to add it; **×** removes it.

![The settings Mark changes of with sut.id, environment.id and device.details, and Show annotations turned on](images/line-marks-settings.png)

Useful attributes are those that explain a jump in a trend:

| Attribute | Marks |
|---|---|
| `sut.id` | Another version of the system under test. |
| `environment.id` | Another shared environment, for example an upgraded server. |
| `device.details` | Other details of the device (operating system, driver) under the same device name. |

The attribute must be one the points of the line have: in a trend after a
[Reduce](reduce.md), each point keeps the attributes of its run.

### Show annotations

With **Show annotations**, the chart shows the annotations of what the
line covers: of its runs, its test cases and the time range of a time
axis.

- An annotation of a **run** is a dotted vertical line at the first point
  of that run, labelled with the first line of its text.
- An annotation of a **time** is drawn at its time, if x is a time.
- Every annotation, also those of **test cases**, is listed under the
  chart under **Annotations**, with its time and what it belongs to.

The built-in chart [**Trends**](../../built-in-charts/trends.md) is a line chart with marks and annotations.
Here it shows the load time of one case on `pixel-8-lab-1` in early
November, with the band of the confidence interval:

![A trend of the mean load time from 7.8 to 9.9 s over the start of the runs, with dashed marks labelled sut.id changed, sut.id, environment.id changed and sut.id, device.details changed, and dotted annotations "meshopt decoder 0.21 merged", "Streaming backend upgraded to hub 2.4.0." and "meshopt decoder regression fixed."](images/line-marks.png)

### Show attachments

With **Show attachments**, the chart marks the
[attachments](../../runs/attachments.md#attachments-on-a-chart) of the
samples its lines come from: a pin on the line of a sample, at the place
on x that the harness stored with the file, for example a screenshot
taken at second 5.1 of a series over time.

- Point at a pin to see the picture, the file name and what the harness
  stored with it. Click it to open the file.
- The tooltip of the chart lists, under the values of the lines, the
  files near the place on x the mouse points at.
- Every file with a place is also listed under the chart under
  **Attachments**, with its place; click a name to open it.

A file has a place on a line if:

- the line is the frames of **one sample**: a median over samples has no
  sample, so it shows no files. Show one line per sample instead, for
  example with `sample.id` in the group levels;
- **x** is the column `x` of a series (also after [Resample](resample.md));
- the harness stored a value under the name of the series' x-dimension,
  such as `time`, in a unit that converts to that of x.

The built-in chart [**Series**](../../built-in-charts/series.md) shows
attachments when it draws one line per sample.

## What a line chart draws

- **One line per frame**, in the color of its color group or of its name
  (see [Groups become panels and colors](../visualizations.md)).
- **Dots** on lines with up to 60 points. On longer lines, only a point
  without a neighbour gets a dot, so that it does not disappear.
- **Gaps** where y has no value: the line is not joined across it, and a
  note under the chart counts these points.
- A **tooltip** for the position of the mouse: the value of x, and the
  value of each line there. Where the frame has the counts of a
  [Reduce](reduce.md), the tooltip adds them, `n` and how many had no
  value, so that a mean of two samples does not look like one of a
  hundred.

Long lines are thinned out by the server before they are drawn: each line
keeps at most about 2,000 points, the lowest and the highest of each part
of the line, so that peaks stay visible. Exports keep all points.

## Use variables

**x**, **y**, **Low** and **High** take a variable of the type attribute,
so the viewer can choose, for example, whether a trend runs over
`run.started_at` or over `sut.tag`. **Mark changes of** takes a variable of
the type list of attributes, and so does each of its entries. The units of
the axes take a text variable. See [Variables](../variables.md).

## In the chart's JSON

The line chart of the first picture:

```json
{
  "id": "progress",
  "type": "line",
  "input": "band",
  "x": "x",
  "y": "median",
  "low": "min",
  "high": "max"
}
```

With marks and annotations, as in the built-in **Trends**:

```json
{
  "id": "chart",
  "type": "line",
  "input": "relative",
  "x": "run.started_at",
  "y": "a.mean",
  "low": "a.ci_low",
  "high": "a.ci_high",
  "marks": ["sut.id", "environment.id", "device.details"],
  "annotations": true
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#visualizations)
describes the JSON of all visualizations, as the server, the REST API and MCP read it.

## Next steps

- [Scatter plot](scatter.md) draws points without joining them.
- [Resample](resample.md) and [Combine](combine.md) turn many series into
  a median with a band.
- [Visualizations](../visualizations.md) explains panels, colors, units and
  log scales.
