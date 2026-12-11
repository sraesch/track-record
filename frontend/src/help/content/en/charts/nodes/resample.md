---
order: 8
---

# Resample

A resample puts series onto a **common grid** of x values. It reads
[frames](../../glossary.md#frame) with an `x` column, such as the frames of
`series.loaded`, and gives each of them new points at evenly spaced x
values, with the other columns interpolated between the measured points.
All frames of a group get the same grid.

You need it where series must line up point by point. A
[combine](combine.md) computes across frames only where they have the same
x values; frames measured at other moments, or with another number of
points, are an error that asks for a resample first. Nothing resamples on
its own. A resample is also useful to cut series to a range of x, or to
thin out long series to fewer points.

## Add a resample

Select the node whose series you want on a grid, usually a
[source](source.md) with a series metric or a [group](group.md) after it,
then click **Resample** under **Add node** in the list on the left. The
new node reads the selected node. A new resample has no settings: 200
points over the range of each group, interpolated linearly.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose series it resamples. |
| **From** | no | The first x of the grid. Empty: the smallest x of the group. |
| **To** | no | The last x of the grid. Empty: the largest x of the group. |
| **Points** | no | How many points the grid has, from 2 to 10,000. Empty: 200. |
| **Interpolation** | no | **Linear** (the default) or **Step**: how values between measured points are found. |

On the canvas, **From** and **To** are in the section **Range**,
**Points** and **Interpolation** in the section **Grid**.

![The settings From 0, To 10, Points 11 and Interpolation Default (Linear), each with a Variable switch](images/resample-settings.png)

### From and to

The range of the grid, in the unit of x, such as seconds for
`series.loaded`. Both ends are points of the grid. Without them, the grid
of each innermost group spans from the smallest to the largest x of all
its frames, so that every frame fits. You can set only one of them; the
other end then comes from the group.

A range beyond a series is allowed: grid points before its first or after
its last point get **no value** (see [Interpolation](#interpolation)).

| Problem | What to do |
|---|---|
| to (…) must be greater than from (…) | Swap the two values. |

### Points

The number of grid points, ends included, from 2 to 10,000; 200 by
default. With **From** 0, **To** 10 and 11 points, the grid has a point at
every second: 0, 1, 2, … 10.

| Problem | What to do |
|---|---|
| Enter a whole number from 2 to 10,000. | The value is a fraction, less than 2 or more than 10,000. |

In the chart's JSON, a number out of range is reported as **a grid has 2
to 10000 points, not …**.

### Interpolation

How the value at a grid point between two measured points is found:

- **Linear** (the default) draws a straight line between the two measured
  points. Use it for values that change smoothly, such as the share of a
  model that is loaded.
- **Step** holds the value of the last measured point until the next one.
  Use it for values that change in steps, such as a counter or a setting.

On the seeded data, `series.loaded` is measured every 0.25 s: 3.82 % at
0.5 s and 6.73 % at 0.75 s. A grid point at 0.6 s gets 4.98 % with
**Linear** and 3.82 % with **Step**.

Outside a series and next to no value:

- **Before** the first point of a series, a grid point has **no value**.
- **After** its last point, it has no value with **Linear**, and the last
  value with **Step**. A grid from 35 s to 50 s on a series that ends at
  40 s gives no value at 45 s and 50 s with **Linear**, and the value of
  40 s with **Step**.
- Next to a point with no value, the grid point has no value too.

## What a resample produces

The same tree as its input: the same frames, with the same attributes, in
the same groups. Each frame has new points, one per grid point:

- `x` holds the grid, converted to the unit of the first frame of the
  group. Frames whose x is of another kind, for example a distance where
  the first frame has a time, fail the node.
- Every other column is interpolated at the grid points.
- A group without any points has no grid when **From** and **To** are
  empty. With both set, its frames get the grid with no values.

On the seeded data, the resample of the screenshots puts the 24 series of
`series.loaded` in the latest run onto 11 points from 0 to 10 s:

![The preview of the resample: Shared by all 24 frames, then Frame 1 with 11 points, x from 0 to 10 s and y from 0 to 39.36 %](images/resample-preview.png)

Select the [line chart](line.md) after it to see the series on the grid,
with one point per second:

![The preview of a line chart after the resample: 24 lines of series.loaded in percent over the time from 0 to 10 s, each with a dot at every second](images/resample-chart.png)

The seeded series are all measured on the same 0.25 s steps, so they would
line up without a resample. Series from different harnesses or devices, or
series that a [filter](filter.md) on points has cut at different places,
usually do not.

A resample needs series. On frames without `x`, such as those of
`load_time`, the node reports **resample needs frames with an x column:
the points of a series**:

![The form of the resample "grid" with the problem that resample needs frames with an x column: the points of a series](images/resample-problem.png)

## Use variables

**From**, **To** and **Points** take a variable of type number, and
**Interpolation** one of type text with the value `linear` or `step`. Each
has a **Variable** switch. See [Variables](../variables.md).

## Limits

- A grid has at most **10,000 points**.
- The new points count toward the budget of points of a chart run. A
  resample checks before it makes them, and a run that would go over the
  budget fails at this node: choose fewer points.

## In the chart's JSON

The resample of the screenshots; `interp` is left out for linear:

```json
{
  "id": "grid",
  "type": "resample",
  "input": "loading",
  "from": 0,
  "to": 10,
  "points": 11
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Combine](combine.md) computes across the frames of a group, point by
  point, for example the median of the series with a band.
- [Match](match.md) pairs the series with those of a reference run, and a
  combine after it computes the difference.
- [Line chart](line.md) draws one line per frame.
