---
order: 15
---

# Bar chart

A bar chart draws **one bar per point**, over a category such as the
device or a parameter. Use it to compare a few values side by side: the
mean load time per device, a statistic per release. It can draw **error
bars**, for example a confidence interval.

![A bar chart of the mean load time per device: for iphone-15-lab-1, macbook-m3-lab-1 and pixel-8-lab-1 a blue bar for param.pipeline: draco and an orange one for meshopt, between 6 and 12 s, each with a black error bar of its confidence interval](images/bar-chart.png)

## Add a bar chart

Click **Bar chart** under **Add node**, or drag it onto the canvas, and
connect the node whose result it should draw. Nothing reads it: it ends
the chart.

A bar needs one point per category, so a bar chart usually follows a
[Reduce](reduce.md). The chart above reads `load_time`,
[groups](group.md) it by pipeline and by device,
[concatenates](concatenate.md) the samples of each device and reduces them
to their mean and confidence interval: one [frame](../../glossary.md#frame) per pipeline, with a
point per device.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Category** | yes | Where the bar stands: a column or an attribute, shown as categories. |
| **Value** | yes | The height of the bar: a column. |
| **Low**, **High** | no | Columns for an error bar from low to high. |
| **Group levels** | no | What the group levels become: panels, colors. See [Visualizations](../visualizations.md). |
| **Axes** | no | Unit and log scale of the category and the value. See [Visualizations](../visualizations.md). |

![The settings Category with device.name, Value with mean, Low with ci_low and High with ci_high](images/bar-settings.png)

### Category

**Category** names the attribute (or column) whose values become the
labels along the x-axis, such as `device.name`, `param.bandwidth` or
`sut.tag`. It is always a category axis, also for numbers: each distinct
value gets its place, in the order it first appears. To order the
categories, [Sort](sort.md) the points before the chart.

### Value

**Value** is the column that sets the height, such as `mean` or `p95`.
The value axis always starts at 0, so that the heights of bars can be
compared, unless it has a log scale.

### Low and High

With both **Low** and **High**, each bar gets an error bar from low to
high, such as `ci_low` and `ci_high` of a [Reduce](reduce.md). They are
drawn on the value axis, so their units must convert to that of the value.
A bar without a value has no error bar.

With error bars, clicking a name in the legend does not hide its bars, as
the error bars could not follow them.

## What a bar chart draws

- **A bar per point** at its category. The frames of a panel stand **side
  by side** in each category, each in its color: here one frame per
  pipeline.
- A **tooltip** for each category, with the value of every bar there and,
  after a reduce, its counts `n` and how many had no value.
- A **note** under the chart for points without a value, which have no
  bar, and for points without a category.

Give each frame at most one point per category. Two points of one frame
in the same category are two bars at the same place.

## Use variables

**Category**, **Value**, **Low** and **High** take a variable of the type
attribute, so the viewer can choose, for example, the statistic or what to
compare along the x-axis. The units of the axes take a text variable. See
[Variables](../variables.md).

## In the chart's JSON

```json
{
  "id": "bars",
  "type": "bar",
  "input": "stats",
  "category": "device.name",
  "value": "mean",
  "low": "ci_low",
  "high": "ci_high"
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#visualizations)
describes the JSON of all visualizations, as the server, the REST API and MCP read it.

## Next steps

- [Box plot](box.md) shows the spread of all samples instead of one
  statistic.
- [Table](table.md) lists the same numbers.
- [Visualizations](../visualizations.md) explains panels, colors, units and
  log scales.
