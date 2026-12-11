---
order: 4
---

# Group

A group node sorts [frames](../../glossary.md#frame) into
[groups](../groups-and-levels.md) by a **key**: frames with the same
values of the key's attributes end up in the same group. It takes one
input and gives the same frames, arranged in one more **level** of groups.

Use it to say what belongs together: one group per pipeline to give each
pipeline its own color, one group per case and device to get one line each,
or one group per run so that a later merge summarizes each run.

![The chart editor with the group by_pipeline selected: the graph fps → by_pipeline → chart, the preview below it with 2 groups, and the settings of the group on the right](images/group-editor.png)

## Add a group

Click **Group** under **Add node**, or drag it onto the canvas, and connect
the node whose frames it should split, usually a source or a filter. A new
group has no key yet, so the node shows a problem until you add an
attribute under **By**.

A group splits the frames of **every innermost group** of its input. Put
two group nodes in a row to get two levels: the second splits each group of
the first. See [Groups and levels](../groups-and-levels.md#levels).

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose frames it splits. |
| **By** | yes | The key: the attributes and families to group by. |
| **Except** | no | Attributes to take out of the families in **By**. |

**By** is on the node itself; **Except** is in the section **Key**, which
opens with a click.

### By

**By** lists the attributes of the key, such as `param.pipeline` or
`device.name`. Type a name under **Add to By** and press Enter or **+**.
The field suggests the families and the attributes that the frames of the
input have; `param.` and `asset.` stand for the parameters and assets,
whose names you complete yourself.

![The By setting with the entry param.pipeline, and under Add to By the typed text "dev" with the suggestions device, device.details and device.name](images/group-by.png)

- **One attribute** gives one group per value: `param.pipeline` gives the
  groups `draco` and `meshopt`.
- **Several attributes** give one group per **combination** of their
  values, still one level: `param.pipeline` and `param.bandwidth` give four
  groups such as `param.pipeline: draco, param.bandwidth: 20 Mbit/s`.
- A **family** stands for all its attributes: `run`, `case`, `device`,
  `sample` and `source`. `case` is the case of a benchmark: the scenario
  with its version, its assets and its parameters.

> **Tip:** Group by `case`, not by `scenario.name`, when the groups should
> be cases. A changed scenario is a new version, and `scenario.name` alone
> puts both versions into one group.

A name that is neither an attribute nor a family, such as `foo`, is a
problem of the setting. **By** needs at least one entry.

### Except

**Except** takes attributes out of the families in **By**. With **By**
`case` and **Except** `param.bandwidth`, the frames of a case are grouped
across its bandwidths: one group per scenario, asset and pipeline.

![The By setting with the entry case and the Except setting with the entry param.bandwidth](images/group-except.png)

Another use: **By** `device` groups by `device.name` and `device.details`,
so a device whose operating system was updated gets two groups. **Except**
`device.details` keeps it in one.

### How the groups are ordered

The groups come in the order of their key values: numbers first, by value
(`20 Mbit/s` before `100 Mbit/s`), then times, texts (`draco` before
`meshopt`), booleans and lists. With several attributes, the first decides,
then the next. Frames **keep their order** inside each group. The same value in two units, such as a
parameter of `10 Mbit/s` and one of `10 kbit/s`, gives two groups.

### Frames without a value

A frame that does not have an attribute of the key still gets a group: all
such frames together form a group of their own, ordered last, with no value
for that attribute. A key that no frame has puts all frames into one group:

![The preview of a group by param.codec: 1 group with the key param.codec: —, holding all 12 frames](images/group-missing.png)

If a group shows `—` where you expected values, check the spelling of the
attribute in the preview of the input.

## What a group produces

Select the group to see its result in the **Preview**. It shows the number
of groups, each group with its key, and inside it the frames. The frames
are the same as in the input: a group changes no point and no attribute.

![The preview of the group by_pipeline: Shared by all 12 frames, the group param.pipeline: draco open with its 6 frames, Frame 1 to Frame 6, and the group param.pipeline: meshopt with 6 frames](images/group-preview.png)

The groups reach the next node. Nodes that work per group, such as
[Select latest](select-latest.md) or [Resample](resample.md), work on each
innermost group; merging nodes such as [Reduce](reduce.md) turn each
innermost group into one frame.

At the visualization, each level becomes **panels** or **colors** (see
[Groups and levels](../groups-and-levels.md#how-a-chart-shows-levels)).
Here the group by pipeline reaches a line chart whose **Group levels** is
**Color only**: one color per pipeline, with six lines each (3 samples at each
of 2 bandwidths).

![A line chart of series.fps over time with blue lines for param.pipeline: draco and orange lines for param.pipeline: meshopt](images/group-chart.png)

## Use variables

**By** and **Except** can each be a variable of the type **attribute**
with **A list** switched on:

- The **Variable** switch next to the setting replaces the whole list,
  for example to let the viewer choose what the chart is grouped by.
- Once the chart has such a variable, **Add a variable to By** (or **to
  Except**) adds it as one entry, which stands for all its items. `["case", {"var": "along"}]` groups by the
  case and whatever the variable `along` names.

See [Variables](../variables.md) for how to define them.

## In the chart's JSON

```json
{
  "id": "by_pipeline",
  "type": "group",
  "input": "fps",
  "by": ["param.pipeline"]
}
```

With a family and an exception:

```json
{ "id": "per_case", "type": "group", "input": "fps",
  "by": ["case"], "except": ["param.bandwidth"] }
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Flatten](flatten.md) removes levels again.
- [Concatenate](concatenate.md) joins the frames of each group into one.
- [Reduce](reduce.md) computes statistics per group, such as the mean.
- [Groups and levels](../groups-and-levels.md) explains how levels become
  panels and colors.
