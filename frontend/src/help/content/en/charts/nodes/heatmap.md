---
order: 17
---

# Heatmap

A heatmap draws **one cell per point**, at the categories of x and y, and
colors it by a value. Use it to see a value over two dimensions at once,
for example the time until a model is fully loaded per device and
bandwidth, and to spot the combinations that stand out.

![A heatmap in two panels, param.pipeline: draco and param.pipeline: meshopt, each with three devices along x and 20 and 100 Mbit/s along y; the cells range from a light 5.23466 s to a strong blue 37.6364 s, and the cell of pixel-8-lab-1 at 20 Mbit/s in the meshopt panel is outlined dashed and says no value](images/heatmap-chart.png)

## Add a heatmap

Click **Heatmap** under **Add node**, or drag it onto the canvas, and
connect the node whose result it should draw. Nothing reads it: it ends
the chart.

Each combination of x and y should have one point, so a heatmap usually
follows a merge. The chart above reads the derived metric
`derived.time_to_full` of `city-block.glb`, [groups](group.md) it by
pipeline and then by device and bandwidth together, and
[combines](combine.md) each group into its median. The pipeline level is
left and becomes the panels.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **x** | yes | The column of the cell: a column or an attribute, shown as categories. |
| **y** | yes | The row of the cell: a column or an attribute, shown as categories. |
| **Value** | yes | The color of the cell: a column. |
| **Group levels** | no | What the group levels become: only panels, which split the heatmap; one by default. |
| **Axes** | no | Units of x, y and the value, and a log scale for the value (x and y are categories, which have none). See [Visualizations](../visualizations.md). |

### x and y

Both axes are **categories**, also for numbers: `20 Mbit/s` and
`100 Mbit/s` are two rows, not a scale. They keep the order in which their
values first appear; [Sort](sort.md) the points before the chart to change
it.

Two points with the same x and y share one cell, and only one of them can
be seen. Merge them first, as the median above does.

### Value

**Value** is the column that colors the cell, from the background color
for the lowest value to the strongest color for the highest. The scale is
shared by all panels, and the bar next to each panel shows its ends.

With a log scale on the value, the colors follow the logarithm, which
helps when a few cells would otherwise take all the color. A value of 0 or
below cannot be shown on it: its cell says **not on the log scale**.

## What a heatmap draws

- **A cell per point** at its x and y, colored by its value.
- **No value**: a cell whose value is missing is outlined with a dashed
  line and says **no value** (or **not computable** for a difference to a
  partner that is missing). The note under the chart counts these cells.
  Above, meshopt never fully loaded `city-block.glb` on `pixel-8-lab-1` at
  20 Mbit/s, so the derived metric has no value in any of its samples.
- A **tooltip** for each cell with its x, y and value.
- No legend of frames: the color shows the value, so a group level can
  only become panels. A second level, or one set to color, is a problem
  of **Group levels**: flatten the level or merge it first.

## Use variables

**x**, **y** and **Value** take a variable of the type attribute. The
units of the axes take a text variable. See [Variables](../variables.md).

## In the chart's JSON

```json
{
  "id": "heat",
  "type": "heatmap",
  "input": "medians",
  "x": "device.name",
  "y": "param.bandwidth",
  "value": "median"
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#visualizations)
describes the JSON of all visualizations, as the server, the REST API and MCP read it.

## Next steps

- [Table](table.md) with **Across** lists a value over two dimensions as
  numbers.
- [Bar chart](bar.md) compares values over one category.
- [Visualizations](../visualizations.md) explains panels, units and log
  scales.
