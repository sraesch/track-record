---
order: 30
---

# Visualizations

The node at the end of a chart draws what reaches it: as lines, points,
bars, boxes, a heatmap, a single value or a table. This page explains what
all of them share: how their settings name what to draw, how axes and
units work, and how groups become panels and colors. The page of each type
explains what it draws.

| Node | Draws | Roles |
|---|---|---|
| [Line chart](nodes/line.md) | One line per [frame](../glossary.md#frame) | **x**, **y**, optional **Low** and **High** for a band |
| [Scatter plot](nodes/scatter.md) | One dot per point | **x**, **y** |
| [Bar chart](nodes/bar.md) | One bar per point | **Category**, **Value**, optional **Low** and **High** for error bars |
| [Box plot](nodes/box.md) | One box per frame, from its points | **Category**, **Value** |
| [Heatmap](nodes/heatmap.md) | One cell per point | **x**, **y**, **Value** |
| [Single value](nodes/value.md) | One number per point | **Value**, optional **Compare with** |
| [Table](nodes/table.md) | One row per point | **Columns**, optional **Across** |

![The chart editor with a bar chart "bars" selected: the graph from the source to the bar chart, the preview with the mean load time per device in blue for draco and orange for meshopt, and the settings Category device.name, Value mean, Low ci_low and High ci_high on the right](images/visualizations-editor.png)

## One visualization per chart

Every chart ends in **exactly one** visualization. It is the last node of
the graph: it reads one input and nothing reads it. A graph without one, or
with two, is not complete and cannot be saved. Until you add it, the other
nodes still show their preview; with two, the editor says so instead. To
show the same data in two ways, make two charts and place both on a
dashboard.

Add one from **Visualization** under **Add node**, or drag it onto the
canvas, and connect the node whose result it should draw. A new
visualization has empty roles, so it shows problems until you fill them.

## Roles

The settings of a visualization assign **roles**: which column or
attribute goes on which axis, or into which part of the picture. A role
takes a name:

- a **column** of the points, such as `y`, `x`, `mean` or `ci_low`: the
  values that nodes computed;
- an **attribute** of the frames or points, such as `run.started_at`,
  `device.name` or `param.bandwidth`: where a value comes from (see
  [Source](nodes/source.md) for the list).

Which of the two a role takes depends on what it draws:

| Role | Takes |
|---|---|
| **x** of a line chart, scatter plot or heatmap, **y** of a scatter plot or heatmap, **Category** | A column or an attribute |
| **y** of a line chart, **Value**, **Low**, **High**, **Compare with** | A column: a number to draw |
| **Across** of a table | An attribute |
| **Columns** of a table | Columns and attributes |

While you type, the field suggests the names that the input has, and only
those the role takes. A **Value** offers the columns, here those of a
[Reduce](nodes/reduce.md):

![The Value field of a bar chart, empty and in focus, with the suggestions mean, ci_low, ci_high, n and n_no_value](images/visualizations-roles.png)

A name the input does not have is a problem of the setting, for example
**there is no column "avg"; the columns are mean, ci_low, ci_high, n,
n_no_value**, or **"device.name" is an attribute; this takes a column**.

Every role has a **Variable** switch, for a variable of the type
attribute. With it, the person who looks at the chart chooses what to draw,
for example the attribute on the x-axis. See [Variables](variables.md).

## Axes

The kind of an axis follows from the values of its role:

| Values | Axis |
|---|---|
| A column, or an attribute that is a number (`suite.version`, `sut.id`, `attr.<name>`) | Numbers |
| A time (`run.started_at`, `run.ended_at`) | Time |
| A parameter (`param.<name>`) | Numbers if all its values are numbers, else categories |
| Any other attribute (`device.name`, `run.id`, `sut.branch`, ...) | Categories |

The **Category** of bar charts and box plots and the **x** and **y** of a
heatmap are always categories, also for numbers. A category axis keeps the
order in which the categories first appear in the data. To change it, put a
[Sort](nodes/sort.md) before the visualization.

The name of an axis says what it shows, with its unit:

- the column `y` of a source: the metric, `load_time (s)`;
- another column: the column and the metric, `mean of load_time (s)`;
- the column `x` of a series: its dimension, `time (s)`;
- an attribute: its name, `device.name`.

### Units of axes

Every axis has a unit. The **server** converts the values when the chart
runs, so that the picture, an export and the MCP tool `run_chart` show the
same numbers:

- With a **unit of the axis** (**Unit of y**, **Unit of value**, ... in the
  setting **Axes**, in the section **Layout** on the canvas), every value is
  converted to it.
- Without one, the values are converted to the unit of the first frame that
  has one.

![The setting Axes of a bar chart: Unit of Category empty, Log scale for Category off, Unit of Value ms, Log scale for Value off](images/visualizations-axes.png)

With **Unit of value** set to `ms`, the bar chart of the mean load time
draws its bars in milliseconds, and the axis says so:

![The bar chart of the mean load time per device, blue for draco and orange for meshopt, with the value axis "mean of load_time (ms)" from 0 to 12,000](images/visualizations-unit.png)

The unit must measure the same thing as the values: both belong to one
quantity of the [unit catalogue](../metrics.md#the-unit-catalogue). One that does not fit
is a problem of the setting, and the chart cannot run:

![The field Unit of value with MB, outlined in red, and the problem mean is in "s", which cannot be converted to "MB"](images/visualizations-unit-problem.png)

Some details:

- **Low** and **High** are drawn on the axis of **y** or **Value**, and
  **Compare with** on that of **Value**, so they follow its unit. Their
  units must convert to it. They have no axis of their own: set the axis of
  the value instead.
- Without a unit of the axis, a value that does not convert keeps its unit.
  The axis then names every unit it shows, and the tooltips show each value
  in its own. Set a unit on the axis to get one scale.
- **Categories** keep their values unless the axis names a unit: `10 MB`
  and `10 kB` stay two categories. With a unit, they are converted first.
- Group keys, and so the titles of panels, follow the conversion.
- Tables have no axes. They show each value in its unit.

### Log scale

**Log scale for y**, **Log scale for value**, ... draw a number axis on a
log scale, which helps when values span several orders of magnitude. The
server does not change the values; the browser only draws them
differently. Category axes (the category of a bar or box plot, x and y of
a heatmap) have no log scale, so they have no checkbox for it.

A log scale cannot show 0 or a negative number. Such points are not drawn,
and a note under the chart counts them. Here the first point of each line
is 0 %:

![Two panels of a line chart on a log scale from 1 to 100, each with the note 2 points are 0 or below and cannot be shown on the log scale](images/visualizations-log.png)

Points without a value are counted apart from these: no value is not 0.

## Groups become panels and colors

The [groups](groups-and-levels.md) that reach a visualization are not lost:
each [**level**](../glossary.md#level) of groups becomes a
[**panel**](../glossary.md#panel) or a **color**.

- **Panel:** one small chart per group, with the group's key as its title,
  for example `param.bandwidth: 20 Mbit/s`. The panels share the ranges of
  their axes, so that they can be compared at a glance.
- **Color:** the frames of a group get one color and one name in the
  legend, for example `param.pipeline: draco`. A group has the same color
  in every panel.

Here the frames of `series.loaded` were grouped by bandwidth and then by
pipeline: the outer level became the panels and the inner one the colors.

![A line chart in two panels, param.bandwidth: 20 Mbit/s and param.bandwidth: 100 Mbit/s, each with a blue line for param.pipeline: draco and an orange one for param.pipeline: meshopt, rising from 0 to 100 % over 40 seconds](images/visualizations-panels.png)

**Group levels** in the section **Layout** says which level becomes what,
from the outermost level on:

![The Group levels list, open, with Default (panel, color), Panel, then color, Color, then panel, Panel only, Color only and None](images/visualizations-levels.png)

| Choice | Outer level | Inner level |
|---|---|---|
| **Default (panel, color)** | Panels | Colors |
| **Panel, then color** | Panels | Colors |
| **Color, then panel** | Colors | Panels |
| **Panel only** | Panels | — |
| **Color only** | Colors | — |
| **None** | — | — |

With one level, only the first entry of **Group levels** is used: by default it becomes panels.
Choose **Color only** to get one chart with a color per group instead.

A visualization takes at most two levels, and only as many as its **Group levels** name. With more,
the node has a problem, and the chart cannot run until you
[flatten](nodes/flatten.md) levels or merge them with
[Reduce](nodes/reduce.md), [Concatenate](nodes/concatenate.md) or
[Combine](nodes/combine.md):

![The Group levels field with the problem the input has 3 group levels, but only 2 can become panels or colors: flatten or merge them first](images/visualizations-levels-problem.png)

### Names and colors of frames

Within a panel, every frame is drawn on its own: a line, a set of dots, a
row of bars. Its name in the legend and tooltips is

- the key of its color group, where there is a color level;
- else the attributes in which the frames differ, such as
  `device.name: pixel-8-lab-1`. A frame that merged frames with different
  values of an attribute (a line across runs in several environments)
  has none for it, so it is named by the attributes that every frame
  has; one that only some have is added, shown as `—` where a frame lacks
  it, only where the others would give two frames of a panel the same
  name;
- else a number, `#1`, `#2`, ...; a single frame has no name and no legend.

Colors come from the palette of the theme, in the order the names first
appear. Lines beyond the palette are dotted, so that no two look the same.
Click a name in the legend to hide or show its frames.

## What the chart says about missing points

A point is not drawn when it has no place on an axis. A note under each
panel counts such points by reason:

- **no value**: a column has no value at that point, for example a derived
  metric whose threshold was never reached. Lines have a gap there, and
  the heatmap outlines the cell. No value is still counted in the
  statistics before it, never computed with.
- **no value on an axis, or one the axis cannot show**: an attribute that
  the point does not have, or one that is not a number or a time on a
  number or time axis.
- **0 or below on a log scale**: see [Log scale](#log-scale).

A result without any frame shows **The chart has no data.** instead of a
chart.

## In the editor and on the chart page

In the editor, select the visualization to see the chart in the
[**Preview**](editor.md#the-preview). The preview reads all runs, as the
[chart's page](saved-charts.md#a-charts-page), a dashboard and an
[export](saved-charts.md#export-the-data) do.

## In the chart's JSON

A visualization names its roles directly; `levels` and `axes` are
optional:

```json
{
  "id": "bars",
  "type": "bar",
  "input": "stats",
  "category": "device.name",
  "value": "mean",
  "low": "ci_low",
  "high": "ci_high",
  "levels": ["panel", "color"],
  "axes": { "value": { "unit": "ms", "log": false } }
}
```

`levels` lists the roles of the levels from the outermost on (`[]` for
**None**). `axes` is keyed by the main role of each axis: `x` and `y`,
`category` and `value`, or `value` alone.
