---
order: 6
---

# Sort

A sort puts things in order: the [frames](../../glossary.md#frame) of each
group, the groups of the innermost level, or the points of each frame. It
orders them by one or more **keys**, each ascending or descending. Nothing
is added or removed.

Order matters wherever a chart shows things one after the other: the rows
of a [table](table.md), the bars of a [bar chart](bar.md), the panels and
colors of groups, and the points that a [concatenate](concatenate.md)
joins. Without a sort, a [source](source.md) gives its frames in the order
of the runs' measured start, and a [group](group.md) orders its groups by
their key values, ascending.

## Add a sort

Select the node whose result you want to order, then click **Sort** under
**Add node** in the list on the left. The new node reads the selected
node. A new sort has no keys yet, so it shows a problem until you add one.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose result the sort orders. |
| **By** | yes | The keys to order by, the first one first. |
| **Target** | no | **Frames** (the default), **Groups** or **Points**: what to order. |

On the canvas, the node shows its keys; the pencil next to them opens them
in a dialog. **Target** is in the section **Scope**.

![The settings of a sort: By with Key 1 param.pipeline and Key 2 param.bandwidth, both Descending, and Target Groups](images/sort-keys.png)

### By

Click **Add key** to add a key, and **×** to remove one. Each key is a
name and a **Descending** check box:

- For **Frames** and **Groups**, the name is an attribute, such as
  `run.started_at`, `param.bandwidth` or `attr.usable`. Families such as
  `case` are not keys here: name the attributes.
- For **Points**, it can also be a column, such as `y`, `x` or `mean`.

The things are ordered by the first key; where it is equal, by the second,
and so on. Where all keys are equal, they keep the order they had: the
sort is stable.

Values are ordered as follows:

- Numbers by value, so `10` comes before `100`, and `10` equals `10.0`.
- Of different kinds, numbers come first, then times, texts, booleans and
  lists.
- **Missing values come last**, also when the key is descending.
- **Descending** reverses the order of the values that are there.

| Problem | What to do |
|---|---|
| sort needs at least one key | Add a key. |
| there is no attribute "…" | The name is misspelled or the input has no such attribute; families such as `case` are not accepted. Pick one from the suggestions. |
| "y" is a column; this takes an attribute | Frames and groups are ordered by attributes. To order by a value, set **Target** to **Points**, or [reduce](reduce.md) the frames first so that the value becomes a column of points. |

![A sort of frames by the column y: the key is red, with the problem that y is a column and this takes an attribute](images/sort-column-problem.png)

### Target

- **Frames** (the default) orders the frames inside each innermost group,
  or the whole list where there are no groups.
- **Groups** orders the groups of the innermost level, inside each group
  above them. A group is ordered by the value of its key, or, for an
  attribute that is not part of its key, by the value that all its frames
  share; a group whose frames differ in it counts as missing. If the input
  has no groups, the editor reports **the input has no groups to sort**.
- **Points** orders the points inside each frame, by their columns and
  attributes. A point without an attribute of its own takes the value of
  its frame.

## What a sort produces

The same tree as its input, in another order: the same frames, groups,
points, attributes and levels.

On the seeded data, a [group](group.md) by `param.bandwidth` and
`param.pipeline` gives four groups in the order of their keys: 20 Mbit/s
draco, 20 Mbit/s meshopt, 100 Mbit/s draco, 100 Mbit/s meshopt. The sort
of the screenshots orders them by pipeline, descending, then by bandwidth,
descending:

![The preview of the sort: Shared by all 19 frames, then 4 groups in the order 100 Mbit/s meshopt, 20 Mbit/s meshopt, 100 Mbit/s draco and 20 Mbit/s draco](images/sort-groups-preview.png)

With **Target** **Points** and the key `y`, descending, a source of
`series.fps` gets the highest frame rates first in each frame. The `x`
column comes along with each point, so the time of each value stays with
it:

![The preview of a sort of points by y, descending: Shared by all 24 frames, then Frame 1 with 161 points, starting with 43.7 fps at x 39.25 s and 39.5 s, then 43.3 fps at 38.75 s](images/sort-points-preview.png)

## Use variables

The settings of a sort take no variables.

## In the chart's JSON

The sort of the screenshots. A key without `"desc": true` is ascending,
and `target` is left out for frames:

```json
{
  "id": "order",
  "type": "sort",
  "input": "cases",
  "target": "groups",
  "by": [
    { "key": "param.pipeline", "desc": true },
    { "key": "param.bandwidth", "desc": true }
  ]
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Select latest](select-latest.md) keeps the frames of the latest runs.
- [Concatenate](concatenate.md) joins the frames of each group into one
  frame, in their order.
- [Groups and levels](../groups-and-levels.md) explains how the order of
  groups becomes the order of panels and colors.
