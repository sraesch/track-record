---
order: 11
---

# Concatenate

A concatenate node joins [frames](../../glossary.md#frame): the frames of
each innermost [group](../groups-and-levels.md) become **one frame** that
holds all their points, one after the other. It takes one input and has no
settings.

Use it when several samples should count as one set of values:

- **One box per group.** A [box plot](box.md) draws one box per frame from
  its points. Concatenate the samples of a pipeline, and the box shows all
  of them.
- **Statistics across samples.** [Reduce](reduce.md) computes its
  functions over the points of each frame. Concatenate the samples first,
  and the mean is the mean of all samples, not of each one.
- **All values in one series**, for a scatter plot or a table.

## Add a concatenate

Click **Concatenate** under **Add node**, or drag it onto the canvas, and
connect the node whose frames it should join, usually a [Group](group.md).
What ends up in one frame is decided by the groups before it:

- On a **flat list**, without any group, all frames become one frame.
- On **groups**, each innermost group becomes one frame, and that level
  disappears. The levels above stay.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose frames it joins. |

## What a concatenate produces

The example reads the load times of the smaller model on `pixel-8-lab-1`,
groups them by bandwidth and then by pipeline, and concatenates: the three
samples of each pipeline and bandwidth become one frame with three points.
The level of the pipelines is gone; the bandwidths stay as groups.

![The preview of the concatenate: Shared by all 4 frames, then the group param.bandwidth: 20 Mbit/s with 2 frames; Frame 1 with the attributes case_execution.id, param.pipeline draco and test_case.id, and 3 points under y s, each with its sample.id and sample.repetition](images/concatenate-preview.png)

- The new frame has the **columns** of the frames it joins, here `y` in
  `s`, and their points in order: all points of the first frame, then all
  of the second, and so on.
- It keeps the **attributes that all its frames share**, here the run, the
  case with `param.pipeline` and `param.bandwidth`, and the device.
- Every **point** keeps the attributes in which its frame differed from the
  others, here `sample.id` and `sample.repetition`. The preview shows them
  as columns of the points. A visualization or a later node can use them
  like any attribute, for example as the x of a scatter plot.

A box plot of the frame rate of the same samples, built the same way, shows
one box per pipeline from all points of its three series, in one panel per
bandwidth:

![A box plot of series.fps in two panels, param.bandwidth: 20 Mbit/s and param.bandwidth: 100 Mbit/s, each with one box for draco and one for meshopt, all near 60 fps with whiskers down to 0](images/concatenate-box.png)

> **Tip:** Concatenated series are not sorted by `x`: the points of the
> second sample start again at 0 s. A line chart draws them in their order
> and goes back and forth. Add a [Sort](sort.md) of the points by `x`
> after the concatenate, or keep the samples as frames of their own.

### Frames need the same columns

All frames of a group must have the same columns, with the same units and,
for `x`, the same dimension. Frames of one source always do. Otherwise
the run fails with "concatenate needs frames with the same columns", naming
the columns of both.

### After a match

The groups of a [Match](match.md) hold frames of different inputs, and
concatenating them is a problem of the node that asks you to use
[Combine](combine.md). A [Group](group.md) after the match, followed by a
concatenate, works: the group keeps the inputs apart, so each input's frames
are joined on their own.

## In the chart's JSON

A concatenate has no settings of its own:

```json
{ "id": "samples", "type": "concatenate", "input": "by_pipeline" }
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Reduce](reduce.md) turns the joined points into statistics, such as the
  mean of all samples with its confidence interval.
- [Box plot](box.md) draws one box per frame.
- [Sort](sort.md) orders the points of each frame.
- [Select latest](select-latest.md#target) on **Points** keeps the latest
  runs after joining frames of several runs.
- [Groups and levels](../groups-and-levels.md#merging-works-per-innermost-group)
  explains which frames are merged together.
