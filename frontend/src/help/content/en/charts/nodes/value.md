---
order: 18
---

# Single value

A single value shows **one number per point**, large, on a tile. Use it
for the figure that matters at a glance, often on a
dashboard: the mean load time of the latest run, the share of loads that
finished. It can **compare** the number with another one and show the
difference.

![Two tiles: param.pipeline: draco with 6.1794 s and param.pipeline: meshopt with 6.36322 s](images/value-tiles.png)

## Add a single value

Click **Single value** under **Add node**, or drag it onto the canvas, and
connect the node whose result it should draw. Nothing reads it: it ends
the chart.

Every point becomes a tile, so the input should have only the points you
want to show: usually one per [frame](../../glossary.md#frame), after a [Reduce](reduce.md) or a
[Combine](combine.md). The tiles above read the load times of the latest
nightly run on `pixel-8-lab-1` (**Latest runs** 1), [group](group.md) them
by pipeline and combine each group into its mean: one frame per pipeline
with one point.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Value** | yes | The number of the tile: a column. |
| **Compare with** | no | A column to compare the value with. |
| **Group levels** | no | What the group levels become: panels, colors. See [Visualizations](../visualizations.md). |
| **Axes** | no | The unit of the value. See [Visualizations](../visualizations.md). |

![The settings Value with a.mean and Compare with with b.mean](images/value-settings.png)

### Value

**Value** is the column to show, such as `mean`. The number is rounded to
six significant digits; hover over it to see every digit. A point without
a value shows **no value**.

### Compare with

**Compare with** names a second column of the same point, usually the
same statistic of a reference. The tile then shows the difference, in the
unit of the value and in percent of the reference, and the reference
itself:

![A tile with 6.26647 s and below it -1.11342 s (-15.0872 %) against 7.37989 s](images/value-compare.png)

This tile compares the mean load time of the latest run with that of the
run of release `v1.5.0`: two [sources](source.md), each
[combined](combine.md) into its mean, paired with [Match](match.md) and put
side by side with a combine without expressions. The value is `a.mean`,
the comparison `b.mean`.

The comparison follows the unit of the value. Where either has no value,
or their units cannot be converted, the tile says **Not computable against**
the reference. Against 0, it shows only the absolute difference.

## What a single value draws

- **A tile per point**, in the order of the frames and their points.
- The **name** of the frame above the number: its color group, or the
  attributes in which the frames differ, here `param.pipeline: draco`. A
  single frame has no name.
- With panels, a heading per panel with its tiles below it.

The tiles are text, not a picture: screen readers read them, and they can
be copied.

## Use variables

**Value** and **Compare with** take a variable of the type attribute. The
unit takes a text variable. See [Variables](../variables.md).

## In the chart's JSON

```json
{
  "id": "tile",
  "type": "value",
  "input": "side",
  "value": "a.mean",
  "compare": "b.mean"
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#visualizations)
describes the JSON of all visualizations, as the server, the REST API and MCP read it.

## Next steps

- [Match](match.md) pairs a result with a reference to compare against.
- [Table](table.md) shows several numbers per row.
