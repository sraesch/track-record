---
order: 2
---

# Filter

A filter keeps only part of what it reads: the
[frames](../../glossary.md#frame) that meet all its conditions, or, within
each frame, the points that meet them. Everything else passes through
unchanged: the frames keep their attributes, columns and order, and groups
keep their keys.

Use a filter to narrow down what a [source](source.md) read, for example
to one bandwidth, to one pipeline, or to the slow loads only. Where you
can, narrow the source's [run filter](source.md#run-filter) instead: it
reads less. A filter is for what the run filter cannot say, such as a
condition on a value, on a [derived attribute](derive.md) or on the
points of a series.

![The chart editor with a filter "bandwidth" between the source "loads" and a scatter plot: the condition param.bandwidth = 20 on the node and in the form on the right, and the preview below: Shared by all 7 frames, then Frame 1 with its attributes and its one point](images/filter-editor.png)

## Add a filter

Select the node whose result you want to filter, then click **Filter**
under **Add node** in the list on the left. The new node reads the
selected node. You can also drag **Filter** onto the canvas and connect
its input yourself, or choose it under **Input** in the form.

A new filter has no conditions and keeps every frame.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose result the filter reads. |
| **Conditions** | no | What a frame, or a point, must meet to be kept. Without any, everything is kept. |
| **Applies to** | no | **Frames** (the default) or **Points**: what the conditions keep or drop. |

On the canvas, the node shows its conditions; the pencil next to them
opens them in a dialog. **Applies to** is in the section **Scope**.

### Conditions

Each condition has three parts:

- **Attribute or column**: the name of an [attribute](../../glossary.md#attribute) or
  [column](../../glossary.md#column) to test, such as `param.bandwidth`,
  `run.tags` or `attr.usable`. The field suggests the columns and
  attributes that the input can have. A column, such as `y` or `x`, only
  works with **Applies to** set to **Points**.
- **Operator**: how to compare (see the table below).
- **Value**: what to compare with. The value is read as JSON, so it
  keeps its type: `20` is a number, `"20"` a text, `true` a boolean and
  `["draco", "meshopt"]` a list. A word that is not JSON, such as
  `draco`, is a text.

Click **Add condition** for another one and **×** to remove one. A frame
or point is kept only if it meets **all** conditions.

![The conditions of a filter: param.bandwidth = 20 and param.pipeline = draco, the button Add condition, and Applies to with Default (Frames)](images/filter-conditions.png)

| Operator | Keeps what … |
|---|---|
| **= equals** | has this value. On `run.tags`: has this tag. |
| **≠ differs from** | has another value. On `run.tags`: does not have this tag. |
| **in one of** | has one of the values of a list, such as `[20, 100]`. On `run.tags`: has one of these tags. |
| **not in** | has none of the values of a list. |
| **< less than**, **≤ at most**, **> greater than**, **≥ at least** | compares as a number or a time, such as `10` or `"2026-11-19T00:00:00Z"`. |
| **exists** | has the attribute at all, whatever its value. It takes no value. |

Things to know about values:

- **Types must match.** `param.bandwidth = 20` keeps the loads at
  20 Mbit/s, but `param.bandwidth = "20"` keeps nothing, because the
  parameter is a number and `"20"` is a text. Parameters keep the type
  the harness uploaded them with.
- **Units are not compared.** `param.bandwidth = 20` meets a bandwidth
  of 20 Mbit/s; write the number in the unit that the attribute has.
- **A missing attribute and [no value](../../glossary.md#no-value) meet no condition**, not even
  **≠ differs from** or **not in**. There is no condition for "does not
  exist"; a [group](group.md) puts the frames without the attribute into
  a group of their own.
- **Times** are written as text in RFC 3339, such as
  `"2026-11-19T00:00:00Z"`, and compare as times.

The editor reports these problems at the condition:

| Problem | What to do |
|---|---|
| there is no attribute "…" | The name is misspelled, or the input has no such attribute. Pick one from the suggestions. |
| "y" is a column; conditions on columns filter points: apply the condition to points (`on: points`) | A column can only be tested point by point: set **Applies to** to **Points**. |
| in and not in take a list of values | Write the values as a list, such as `[20, 100]`. |
| a comparison takes a number or a time | **<**, **≤**, **>** and **≥** do not compare texts. |
| the condition needs a value | Enter a value, or choose **exists**. |
| exists takes no value | Remove the value (in the JSON of the chart). |

![A condition on the column y while Applies to is Default (Frames): the field is red, with the problem that y is a column and conditions on columns filter points](images/filter-column-problem.png)

### Applies to

**Frames** (the default) tests the attributes of each frame and keeps or
drops whole frames.

**Points** tests each point and keeps or drops single points. A point is
tested on its columns (`x`, `y`, or the columns of a
[reduce](reduce.md) such as `mean`) and on its attributes. Where a point
has no attribute of its own, the attribute of its frame counts, so
`param.bandwidth = 20` works on points too. Points have attributes of
their own after a [reduce](reduce.md) or a
[concatenate](concatenate.md), which keep, per point, the attributes of
the frame it came from.

Use **Points** to cut a series, for example to the first 5 seconds with
`x < 5`, or to keep the slow loads only with `y > 10`.

## What a filter produces

The same tree as its input, with less in it:

- With **Frames**, the frames that meet all conditions, in their order.
- With **Points**, every frame with the points that meet all conditions.
- A frame that loses all its points is removed, and so is a group that
  loses all its frames. The levels of the groups stay as they are.

On the seeded data, the latest nightly run of `pixel-8-lab-1` gives 19
load times. The filter `param.bandwidth = 20` keeps 7 of them; with the
second condition `param.pipeline = draco`, 4 remain. The condition
`y > 10` on **Points** keeps a single frame: the large model `city-block.glb`
at 20 Mbit/s with draco, which loaded in 24.25 s. The other 18 frames lost
their only point and were removed.

![The preview of the filter with y > 10 on points: Frame 1 with its attributes, among them param.bandwidth 20 Mbit/s, param.pipeline draco and the asset city-block.glb, and its one point, y 24.25 s](images/filter-points-preview.png)

## Use variables

The **Value** of each condition has a **Variable** switch. It takes a
variable of type text, number, yes or no, or time; for **in one of** and
**not in**, one that is a list. With a variable for the bandwidth, the
person who looks at the chart chooses which bandwidth to show. The
attribute, the operator and the list of conditions take no variables.
See [Variables](../variables.md).

## In the chart's JSON

The filter of the first screenshot, with its default **Applies to**
left out:

```json
{
  "id": "bandwidth",
  "type": "filter",
  "input": "loads",
  "conditions": [
    { "attribute": "param.bandwidth", "op": "=", "value": 20 }
  ]
}
```

The filter of the slow loads, on points:

```json
{
  "id": "slow",
  "type": "filter",
  "input": "loads",
  "on": "points",
  "conditions": [{ "attribute": "y", "op": ">", "value": 10 }]
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Group](group.md) splits the frames that are left, for example by case.
- [Select latest](select-latest.md) keeps only the latest runs.
- [Derive](derive.md) computes an attribute that a filter can then test.
- [Groups and levels](../groups-and-levels.md) explains how groups pass
  through a filter.
