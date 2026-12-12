---
order: 14
---

# Scatter plot

A scatter plot draws **one dot per point**. Both axes take a column or an
attribute, so it shows how two things relate: the spread of a measurement
against its mean, a metric against a parameter, or one metric against
another. Unlike a [line chart](line.md), it does not join the points, so
their order does not matter.

![A scatter plot of the standard deviation of load_time (0 to 1 s) against its mean (0 to 40 s), blue dots for param.pipeline: draco and orange ones for meshopt, most of them below 10 s and 0.4 s, and the note 2 points have no value and are not drawn](images/scatter-chart.png)

Each dot above is one case on one device, in the preview of the editor,
which reads the latest nightly run: the
samples of each were [concatenated](concatenate.md) and
[reduced](reduce.md) to their mean and standard deviation. Two cases had
only one sample left, whose standard deviation has no value: the note
under the chart counts them.

## Add a scatter plot

Click **Scatter plot** under **Add node**, or drag it onto the canvas, and
connect the node whose result it should draw. Nothing reads it: it ends
the chart.

Every point of every [frame](../../glossary.md#frame) becomes a dot, so the input can be anything
from the frames of a [Source](source.md) to the statistics of a
[Reduce](reduce.md). Frames are told apart by color.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **x** | yes | The position along the x-axis: a column or an attribute. |
| **y** | yes | The position along the y-axis: a column or an attribute. |
| **Show attachments** | no | Marks the files of each sample, such as screenshots, where they belong on x. |
| **Group levels** | no | What the group levels become: panels, colors. See [Visualizations](../visualizations.md). |
| **Axes** | no | Unit and log scale of x and y. See [Visualizations](../visualizations.md). |

### x and y

![The settings x with mean and y with stddev](images/scatter-settings.png)

Both take a column or an attribute. A column or a numeric attribute gives a
number axis, a time a time axis, and any other attribute a category axis
(see [Axes](../visualizations.md)). Some combinations:

| x | y | Shows |
|---|---|---|
| `mean` | `stddev` | Whether the spread grows with the value, per case. |
| `run.started_at` | `y` | Every sample over time, as in the picture of [Source](source.md). |
| `param.bandwidth` | `y` | Every sample over a parameter. |
| `b` | `a` | One metric against another, after [Match](match.md) and [Combine](combine.md). |

To plot two metrics against each other, read each with its own
[Source](source.md), pair the frames of each sample with [Match](match.md)
and put them side by side with [Combine](combine.md) without expressions:
the result has the columns `a` and `b`.

### Show attachments

With **Show attachments**, the chart marks the
[attachments](../../runs/attachments.md#attachments-on-a-chart) of the
samples its dots come from, as a [line chart](line.md#show-attachments)
does: a pin at the place on x the harness stored with the file, at the
height of the sample's dots there. Point at a pin to see the file, click
it to open it; the list **Attachments** under the chart has them all. x
must be the column `x` of a series, and the dots of a file's sample must
still have their `sample.id`.

## What a scatter plot draws

- **A dot per point** that has a place on both axes, in the color of its
  frame's color group or name.
- A **tooltip** for each dot, with the name of its frame and its values of
  x and y.
- A **note** under the chart for the points it could not draw: without a
  value, without the attribute, or 0 and below on a log scale. A point is
  counted once, for the first reason.

## Use variables

**x** and **y** take a variable of the type attribute, so the viewer can
choose what to plot against what. The units of the axes take a text
variable. See [Variables](../variables.md).

## In the chart's JSON

```json
{
  "id": "dots",
  "type": "scatter",
  "input": "stats",
  "x": "mean",
  "y": "stddev"
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#visualizations)
describes the JSON of all visualizations, as the server, the REST API and MCP read it.

## Next steps

- [Line chart](line.md) joins the points of each frame.
- [Heatmap](heatmap.md) shows a value over two categories.
- [Visualizations](../visualizations.md) explains panels, colors, units and
  log scales.
