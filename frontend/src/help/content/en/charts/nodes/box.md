---
order: 16
---

# Box plot

A box plot draws **one box per [frame](../../glossary.md#frame)**, from the
values of its points: the median, the quartiles, the minimum and the
maximum. Use it to compare how values spread, not only their mean, for
example the load times of all samples per device.

![A box plot of load_time per device: for iphone-15-lab-1, macbook-m3-lab-1 and pixel-8-lab-1 a blue box for param.pipeline: draco and an orange one for meshopt, with whiskers reaching up to 25 and 38 s](images/box-chart.png)

## Add a box plot

Click **Box plot** under **Add node**, or drag it onto the canvas, and
connect the node whose result it should draw. Nothing reads it: it ends
the chart.

A box is made from all points of one frame, so the frames must hold the
values to summarize. Sources give one frame per sample; to get all samples
of a device into one frame, [Group](group.md) by device and
[Concatenate](concatenate.md). The chart above groups by pipeline, then by
device, and concatenates: the pipeline level is left and becomes the
colors (**Group levels**: **Color only**).

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Category** | yes | Where the box stands: a column or an attribute, shown as categories. |
| **Value** | yes | The column whose values make the box. |
| **Group levels** | no | What the group levels become: panels, colors. See [Visualizations](../visualizations.md). |
| **Axes** | no | Unit and log scale of the category and the value. See [Visualizations](../visualizations.md). |

### Category

The category of a box is that of the **first point** of its frame, such
as `device.name`. All points of a frame usually share it. It is always a
category axis, in the order the categories first appear.

### Value

**Value** is the column whose values are summarized, such as `y` of a
source. The box is computed in the browser, the way a
[Reduce](reduce.md) computes percentiles:

| Part | Value |
|---|---|
| Line in the box | The median |
| Box | From the lower quartile (25th percentile) to the upper quartile (75th percentile) |
| Whiskers | From the minimum to the maximum |

There are no separate outliers: the whiskers reach the lowest and the
highest value.

## What a box plot draws

- **A box per frame** at its category. Boxes of different color groups,
  and frames of one color group with the same category, stand side by
  side.
- A legend only with a color level. Without one, each frame still gets its
  own color.
- A **tooltip** for each box with its five values, `n` (the values it was
  made from) and **No value** (the points without one, which are counted
  but not used).

![The box plot with the tooltip of the blue box of iphone-15-lab-1: iphone-15-lab-1, param.pipeline: draco, Maximum 25.167 s, Upper quartile 10.631 s, Median 5.5215 s, Lower quartile 4.33125 s, Minimum 1.334 s, n 12, No value 0](images/box-tooltip.png)

A frame whose points all have no value has no box; the note under the
chart counts its points. On a log scale, a box with a value of 0 or below
is not drawn and is counted too.

## Use variables

**Category** and **Value** take a variable of the type attribute. The
units of the axes take a text variable. See [Variables](../variables.md).

## In the chart's JSON

```json
{
  "id": "boxes",
  "type": "box",
  "input": "samples",
  "category": "device.name",
  "value": "y",
  "levels": ["color"]
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#visualizations)
describes the JSON of all visualizations, as the server, the REST API and MCP read it.

## Next steps

- [Bar chart](bar.md) shows one statistic per category, with error bars.
- [Reduce](reduce.md) computes the same percentiles as columns, for a
  table or an export.
- [Visualizations](../visualizations.md) explains panels, colors, units and
  log scales.
