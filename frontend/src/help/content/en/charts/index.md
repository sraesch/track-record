---
order: 10
---

# Charts

A chart reads stored results and draws them. You build it in the
[chart editor](editor.md) as a graph of **nodes**:
[sources](nodes/source.md) read the results, other nodes filter, group,
merge and compare them, and the chart at the end draws what reaches it.
Saved charts are listed under **Charts** in the side menu; each has a
[page of its own](saved-charts.md) that runs it on the latest results,
exports its data and keeps its history.

Data flows through the graph as [frames](../glossary.md#frame): a source
gives one frame per [sample](../glossary.md#sample), and every later node
takes frames and gives frames.

## Work with charts

- [The chart editor](editor.md): the workspace, a first chart step by
  step, adding and connecting nodes, problems, the preview and saving.
- [Saved charts](saved-charts.md): the list of charts, a chart's page,
  export, history and deleting a chart.

## Nodes

The editor lists the node types in four families, in the order a chart
usually needs them.

### Source

| Node | What it does |
|---|---|
| [Source](nodes/source.md) | Reads a metric from the samples that a run filter picks: one frame per sample. Every chart starts with one. |

### Arrange

Arranging nodes keep the frames apart: they drop, sort, extend or group
them.

| Node | What it does |
|---|---|
| [Filter](nodes/filter.md) | Keeps the frames, or the points, that meet all conditions. |
| [Derive](nodes/derive.md) | Adds an attribute computed from other attributes. |
| [Group](nodes/group.md) | Splits the frames into groups by a key, for example one group per device. |
| [Flatten](nodes/flatten.md) | Removes levels of groups again. |
| [Sort](nodes/sort.md) | Orders frames, groups or points. |
| [Select latest](nodes/select-latest.md) | Keeps the frames, or points, of the latest runs. |
| [Resample](nodes/resample.md) | Puts frames with an x column onto a common grid. |

### Merge

Merging nodes turn several frames into one, or pair frames of several
inputs.

| Node | What it does |
|---|---|
| [Match](nodes/match.md) | Pairs the frames of two or more inputs that have the same key, for example to compare against a reference run. |
| [Reduce](nodes/reduce.md) | Turns every frame into one point of statistics such as the mean; the frames of a group become one frame. |
| [Concatenate](nodes/concatenate.md) | Joins the frames of a group into one frame with all their points. |
| [Combine](nodes/combine.md) | Computes new columns from matched frames, point by point. |

How groups and their levels work across these nodes is explained in
[Groups and levels](groups-and-levels.md).

### Visualization

The node at the end of a chart draws what reaches it. See
[Visualizations](visualizations.md) for what they share.

| Node | What it does |
|---|---|
| [Line chart](nodes/line.md) | One line per frame. |
| [Scatter plot](nodes/scatter.md) | One dot per point. |
| [Bar chart](nodes/bar.md) | One bar per point. |
| [Box plot](nodes/box.md) | One box per frame, from its points. |
| [Heatmap](nodes/heatmap.md) | One cell per point. |
| [Single value](nodes/value.md) | One number per point, on a tile. |
| [Table](nodes/table.md) | One row per point. |

## Variables

A chart can leave settings open and get their values when it runs, for
example the device to show. See [Variables](variables.md).

## Charts outside the web UI

Scripts and AI assistants run saved and built-in charts too, and send
their own specs: through the REST API ([Charts](../../../../../../docs/rest/charts.md)) or
through MCP ([API tokens and MCP](../api-tokens.md#what-an-assistant-can-do)).
Charts saved through MCP appear here with the others. The format of a
chart is the [chart spec](../../../../../../docs/rest/chart-spec.md).
