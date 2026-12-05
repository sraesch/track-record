---
order: 20
---

# Groups and levels

A source gives a flat list of [frames](../glossary.md#frame), one per
[sample](../glossary.md#sample). Most charts need these frames arranged:
one line per device, one bar per pipeline, one small chart per bandwidth.
**Groups** do that. This page explains what a group and a level are, which
nodes add and remove levels, and how a chart draws them.

## Groups and keys

A **group** is a list of frames that belong together, for example all
frames of the pipeline `draco`. Each group has a **key**: the attributes it
was formed by, with their values, such as `param.pipeline: draco`.

A [Group](nodes/group.md) node makes groups. It splits the frames by the
attributes you list under **By**: frames with the same values end up in the
same group. The frames keep their order inside each group, and the groups
are ordered by their key values.

## Levels

Groups can contain groups. Each time a Group node splits frames, it adds
one **level**:

- The output of a source has **no level**: a flat list of frames.
- A Group by `param.pipeline` gives **one level**: one group per pipeline,
  each with its frames.
- Another Group by `param.bandwidth` after it splits **every innermost
  group** again and gives **two levels**: per pipeline, one group per
  bandwidth, each with its frames.

Here are twelve frames after a Group by `param.pipeline` and a second Group
by `param.bandwidth`. Groups hold groups, and only the innermost ones hold
frames:

```mermaid
flowchart LR
  accTitle: Two levels of groups
  accDescr: Twelve frames in two groups by pipeline, draco and meshopt. Each pipeline holds two groups by bandwidth, 20 and 100 Mbit/s, with three frames each.
  subgraph draco["Level 1<br/>param.pipeline: draco"]
    subgraph d20["Level 2<br/>param.bandwidth: 20 Mbit/s"]
      d20f["3 frames"]
    end
    subgraph d100["Level 2<br/>param.bandwidth: 100 Mbit/s"]
      d100f["3 frames"]
    end
  end
  subgraph meshopt["Level 1<br/>param.pipeline: meshopt"]
    subgraph m20["Level 2<br/>param.bandwidth: 20 Mbit/s"]
      m20f["3 frames"]
    end
    subgraph m100["Level 2<br/>param.bandwidth: 100 Mbit/s"]
      m100f["3 frames"]
    end
  end
  draco ~~~ meshopt
  d20 ~~~ d100
  m20 ~~~ m100
  class d20,d100,m20,m100 level2
```

The source alone, with no Group, gives all twelve frames in one flat list
and no level. The first Group adds the outer level, the second one the
inner level.

The **innermost groups** are the groups that hold frames rather than other
groups. Nodes that work per group, such as [Resample](nodes/resample.md)
or [Select latest](nodes/select-latest.md), work on these. All frames are
always at the same depth: there are no groups next to frames.

The preview below the graph shows the groups of the selected node as a
tree, each with its key, and inside them the groups of the next level or
the frames. Attributes that all frames of a group share, apart from its
key, are shown once in the group.
Here, the frame rate of the smaller model on `pixel-8-lab-1`, grouped by
pipeline and then by bandwidth:

![The preview of the group by_bandwidth: 2 groups, the first with the key param.pipeline: draco holds 2 groups, the first with the key param.bandwidth: 20 Mbit/s holds 3 frames](images/groups-and-levels-preview.png)

> **Tip:** One Group node with two attributes, `param.pipeline` and
> `param.bandwidth`, gives **one** level with a group per combination
> (`param.pipeline: draco, param.bandwidth: 20 Mbit/s`, …). Two Group
> nodes give **two** levels. Use two when the chart should show them
> differently, for example as panels and as colors.

## Nodes that remove levels

A chart can only draw a few levels (see [below](#how-a-chart-shows-levels)),
and merging frames needs a level to merge. These nodes take levels away:

| Node | What it does with the levels |
|---|---|
| [Flatten](nodes/flatten.md) | Removes the innermost level, or several, or all. The frames move up into the groups of the level above, in order. Nothing is computed. |
| [Reduce](nodes/reduce.md) | Turns every frame into one point of statistics; the frames of each innermost group become **one frame**. The innermost level disappears. |
| [Concatenate](nodes/concatenate.md) | The frames of each innermost group become **one frame** with all their points. The innermost level disappears. |
| [Combine](nodes/combine.md) | The frames of each innermost group become **one frame**, point by point. The innermost level disappears. |

### Merging works per innermost group

Reduce, Concatenate and Combine **merge**: they replace each innermost
group by one frame. The groups above stay. On a flat list, without any
level, the whole list becomes one frame.

So the levels decide **what is merged together**. Take the frames grouped
by pipeline and then by bandwidth, and concatenate them: the frames of
`draco` at `20 Mbit/s` become one frame, those of `draco` at `100 Mbit/s`
another, and so on. What is left is one level, the pipelines, each with one
frame per bandwidth.

A merged frame keeps the attributes that **all** its frames share. The key
of the removed level is among them, so after the merge each frame still
has its `param.bandwidth`. Concatenate and Reduce also keep, on every point,
the attributes in which its frame differed from the others, such as
`sample.repetition`, so that any attribute can still become an axis.

A typical chart uses this twice: group by what the chart compares, group
again by what one value should summarize, and merge the inner level. The
[Reduce](nodes/reduce.md) page builds such a chart step by step.

> **Note:** [Match](nodes/match.md) also adds a level: a group for each
> frame of its first input, holding the frame and its partners. Reduce and
> Concatenate do not merge these groups, as they hold frames of different
> inputs; combine the inputs with [Combine](nodes/combine.md), or flatten
> the level away.

## How a chart shows levels

The levels that reach the visualization become **panels** and **colors**,
from the outermost level on:

- **Panel**: one small chart per group, titled with its key. Panels share
  their axes, so their values compare at a glance.
- **Color**: one color per group, named by its key in the legend. All
  frames of the group get its color, for example the three samples of one
  bandwidth.

By default the outermost level becomes panels and the next one colors. The
chart with pipeline and bandwidth draws one panel per pipeline, with one
color per bandwidth:

![A line chart of series.fps in two panels, param.pipeline: draco and param.pipeline: meshopt, each with blue lines for param.bandwidth: 20 Mbit/s and orange lines for the other bandwidth](images/groups-and-levels-chart.png)

Without a color level, frames are told apart by what differs between them:
the legend names each frame by the attributes in which the frames differ
(apart from the key of its panel), and each name gets its own color. With
many frames that can be long names such as `case_execution.id: …`; a color
level gives shorter ones.

### Choose what each level becomes

Every visualization has the setting **Group levels**, in the section
**Layout** on the canvas and in the form on the right. It says what the
levels become, outermost first:

| Choice | Outermost level | Second level |
|---|---|---|
| **Default (panel, color)** | Panels | Colors |
| **Panel, then color** | Panels | Colors |
| **Color, then panel** | Colors | Panels |
| **Panel only** | Panels | not allowed |
| **Color only** | Colors | not allowed |
| **None** | not allowed | not allowed |

![The setting Group levels set to Color, then panel, with the help "What the group levels that reach the chart become, outermost first."](images/groups-and-levels-levels.png)

With **Color, then panel**, the same chart shows one panel per bandwidth
and one color per pipeline, which puts the pipelines side by side:

![The same line chart with Color, then panel: two panels, param.bandwidth: 20 Mbit/s and param.bandwidth: 100 Mbit/s, each with blue lines for draco and orange lines for meshopt](images/groups-and-levels-swapped.png)

A single level becomes panels by default. To draw one group per color in
one chart instead, choose **Color only**, as the example on the
[Group](nodes/group.md) page does.

Tables and single values use the levels too: a panel is a table, or a row
of values, of its own; a color level adds a column **Group** to a table.

### Too many levels

A visualization can show at most **two** levels, and only as many as its
**Group levels** name. A graph that reaches it with more is a problem of
the visualization, and the chart cannot run:

![The setting Group levels with Default (panel, color) and the problem "the input has 3 group levels, but only 2 can become panels or colors: flatten or merge them first"](images/groups-and-levels-too-many.png)

Remove levels before the visualization: [Flatten](nodes/flatten.md) them
if the frames should stay as they are, or merge them with
[Reduce](nodes/reduce.md), [Concatenate](nodes/concatenate.md) or
[Combine](nodes/combine.md). Or choose another **Group levels** that names
as many levels as arrive.

## Next steps

- [Group](nodes/group.md): split frames into groups by a key.
- [Flatten](nodes/flatten.md): remove levels again.
- [Reduce](nodes/reduce.md): statistics per group, such as the mean.
- [Concatenate](nodes/concatenate.md): join the frames of a group.
- [Sort](nodes/sort.md): order the groups, and with them the panels and
  colors.
- [Visualizations](visualizations.md): what all charts share.
