---
order: 5
---

# Flatten

A flatten node removes **levels** of [groups](../groups-and-levels.md). It
takes one input and gives the same [frames](../../glossary.md#frame), with
the innermost level of groups (or several, or all) taken away. The frames
move up into the groups of the level above, in their order. Nothing is
computed and no frame changes.

Flatten is the opposite of [Group](group.md). You need it when:

- **A visualization gets too many levels.** A chart can show at most two
  levels, as panels and colors. Flatten the ones it should not show.
- **A group was only needed for one node.** Nodes such as
  [Select latest](select-latest.md), [Resample](resample.md) or
  [Sort](sort.md) work per group. Group, apply the node, then flatten to get
  the frames back as one list.
- **A match should become a list again.** After a [Match](match.md), each
  frame of the first input is a group with its partners. Flatten puts all
  of them into one list, provided the inputs have the same columns.

## Add a flatten

Click **Flatten** under **Add node**, or drag it onto the canvas, and
connect a node whose output has groups: a group, a match or a node after
them. A new flatten removes **one** level.

A flatten whose input has no groups at all is a problem of the node: "the
input has no group level to flatten". Remove it, or put it after the group
it should undo.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose levels it removes. |
| **Group levels** | no | How many levels to remove, innermost first: 1 by default, a number, or all. |

On the canvas, **Group levels** is in the section **Levels**, which opens
with a click.

### Group levels

Leave the number empty to remove the innermost level. Enter a number to
remove that many, counted from the innermost one, or check **All levels**
to get a flat list of frames whatever the input has.

![The setting Group levels with an empty number, the help "Levels to remove, innermost first; 1 by default." and the check box All levels](images/flatten-levels.png)

A number larger than the levels of the input is a problem, because the
flatten would remove levels that are not there:

![The setting Group levels with the number 3 and the problem "the input has only 2 group levels, not 3"](images/flatten-problem.png)

Use **All levels** when the input may have more or fewer levels, for
example because a variable decides the key of a group before it.

## What a flatten produces

The example groups the frame rate of the smaller model on `pixel-8-lab-1`
by pipeline and then by bandwidth: two levels, with 3 frames in each
innermost group. A flatten with the default removes the bandwidths. What
is left is one group per pipeline with all its 6 frames:

![The preview of the flatten: Shared by all 12 frames, the group param.pipeline: draco open with its 6 frames, and the group param.pipeline: meshopt with 6 frames](images/flatten-preview.png)

With **All levels**, all 12 frames are one flat list again, as the source
gave them, but in the order of the groups: first the frames of `draco` at
`20 Mbit/s`, then `draco` at `100 Mbit/s`, and so on.

![The preview of the flatten with All levels: Shared by all 12 frames, then Frame 1 to Frame 12 in one list](images/flatten-all.png)

> **Tip:** Group, then flatten with **All levels**, orders frames by the
> key of the group and keeps their order within each key, without a
> [Sort](sort.md).

The frames keep all their attributes, so the key of a removed level is
still there: each frame above still has its `param.bandwidth`, and a later
node or the chart can use it.

### After a match

Flattening the groups of a [Match](match.md) puts each frame of the first
input next to its partners in one list: `a`, `b`, `a`, `b`, … This only
works when the inputs have the same columns, for example the same metric
from two filters. Otherwise it is a problem that names the columns of each
input and asks you to [combine](combine.md) them instead.

## In the chart's JSON

`levels` is a number of at least 1, or `"all"`. Without it, one level is
removed.

```json
{ "id": "flat", "type": "flatten", "input": "by_bandwidth" }
```

```json
{ "id": "flat", "type": "flatten", "input": "by_bandwidth", "levels": "all" }
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Groups and levels](../groups-and-levels.md) explains what levels are and
  how a chart shows them.
- [Group](group.md) adds a level.
- [Concatenate](concatenate.md) and [Reduce](reduce.md) also remove the
  innermost level, but merge its frames instead of keeping them.
