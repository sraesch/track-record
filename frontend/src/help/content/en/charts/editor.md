---
order: 10
---

# The chart editor

The chart editor builds a chart as a graph of [nodes](index.md#nodes): a
[source](nodes/source.md) reads results, the nodes after it arrange and
merge them, and a [visualization](visualizations.md) at the end draws
them. The editor checks the graph while you work and shows what each node
produces, so you see the data take shape step by step.

Open the editor in one of three ways:

- **New chart** on the [list of charts](saved-charts.md#the-list-of-charts)
  starts with an empty graph.
- **Edit** on a [chart's page](saved-charts.md#a-charts-page) changes a
  saved chart.
- **Duplicate**, in the list or on a chart's page, starts with a copy of
  a chart, built-in ones included.

## The workspace

The editor fills the window:

![The chart editor with the chart Load time per device: the list of nodes and the node types on the left, the graph from the source loads through devices, samples and stats to the bar chart bars on the canvas, the preview of the bar chart below it, and the settings of bars on the right](images/editor-workspace.png)

| Area | What it holds |
|---|---|
| **Bar at the top** | The title, whether the chart is valid, **Edit as JSON**, **Cancel** and **Save**. |
| **Left** | **Nodes**: the nodes of the chart; a click selects one. **Add node**: the node types, by family. **Find a node** above narrows both lists. |
| **Middle** | The **canvas** with the graph, and the **Preview** of the selected node below it. |
| **Right** | The settings, on three tabs: **Node** (the selected node), **Chart** (title and description) and **Variables**. |

Everything you can do on the canvas you can also do in the list on the
left and the forms on the right, with the keyboard and a screen reader.

## Build a chart

This builds a bar chart of the mean load time per client device, the
chart in the picture above.

1. Click **New chart** on the list of charts.
2. Under **Add node**, click **Source**. The source appears on the canvas,
   selected, with its settings on the right.
3. Enter the **Metric**, for example `load_time`. The source reads the
   latest 10 runs; add conditions to its **Run filter** to pick other
   runs, such as a suite (see [Source](nodes/source.md#run-filter)).
4. Click **Group**. A new node reads the selected one, so the group reads
   the source. Add `device.name` to **By**: one group per device.
5. Click **Concatenate**: the samples of each device become one frame.
6. Click **Reduce**: each frame becomes one point with the **mean**.
7. Click **Bar chart**. Set **Category** to `device.name` and **Value**
   to `mean`. The preview draws the chart.
8. Open the **Chart** tab, enter a **Title**, and click **Save**.

The chart's page opens. [Groups and levels](groups-and-levels.md)
explains why the steps 4 to 6 give one bar per device, and
[Visualizations](visualizations.md) what else a chart can draw.

## Add nodes

**Add node** on the left lists the node types in four families:
**Source**, **Arrange**, **Merge** and **Visualization**. Hover over a
type to read what it does; the [list of nodes](index.md#nodes) explains
each.

- **Click a type** to add a node of it. The new node reads the selected
  node and is placed next to it. The line at the bottom of the list says
  which node it will read: `The new node reads stats; a source reads
  nothing.` A source, and a node added while a visualization or nothing
  is selected, reads nothing yet.
- **Drag a type onto the canvas** to add the node where you drop it. It
  reads the selected node too.

A new node is named after its type: `group`, then `group_2`, … Give it a
name that says what it holds, such as `devices`: see
[Rename a node](#rename-and-remove-nodes).

A chart has exactly one visualization and up to 8 sources and 100 nodes.

## Connect nodes

Data flows from left to right. A node's **output** is the point at the
right of its head; its **inputs** are the points at the left of its rows.

- **Drag from an output to an input** to connect them. A node that
  already had an input reads the new one instead.
- A [match](nodes/match.md) has a row per input, named `a`, `b`, …, and a
  row **New input**: connect to it to add an input.
- The **unplug** button next to a connected input disconnects it.

In the form on the right, **Input** (or **Inputs** of a match) does the
same with a list of the nodes.

The canvas does not connect what cannot work: a visualization has no
output, a source no input, and a connection that would make the data run
in a circle is refused.

## Work on the canvas

| To | Do |
|---|---|
| Select a node | Click it, or click it in the list on the left. Its settings open on the right and its result in the preview. A click on the empty canvas unselects it. |
| Move a node | Drag it by its head. |
| Make a node wider | Drag its right edge. A double click on the edge fits it to its content again. |
| Zoom | The **+** and **−** buttons in the corner, or Cmd or Ctrl with the mouse wheel, or pinch on a touchpad. The wheel alone scrolls the page. |
| See the whole graph | **Fit the graph**, the button below **−**. |

With the keyboard, press Tab until a node has the focus, then:

- **Enter** or **Space** selects it and opens its form;
- the **arrow keys** move it;
- **Delete** or **Backspace** removes it.

Moving nodes only changes how the graph looks, not what the chart
computes: the chart is not checked or previewed again.

### Rename and remove nodes

- **Rename**: click the name in the head of a node and type a new one,
  or change **Id** in its form. Nodes that read it follow the new name.
  A name must not be empty or taken by another node.
- **Remove**: the bin in the head of a node asks `Remove <id>?` first;
  **Remove <id>** at the end of its form removes it at once. The nodes
  that read it lose that input.

Nothing is saved until you click **Save**.

## A node on the canvas

![The bar chart node bars on the canvas: its head with the type, the name and the bin, the row Input from stats, the settings Category device.name and Value mean, and the closed sections Error band and Layout](images/editor-node.png)

A node shows its settings where it is, like the nodes of a shader
editor:

- The **head**: the type, the name and the bin that removes the node.
- A **row per input** with its connection point.
- The **settings** a node needs, always. Optional settings are in
  **sections** that open and close with a click, such as **Runs**,
  **Units** or **Layout**. A section opens by itself when one of its
  settings has a value or a problem. Its head shows how many of its
  settings are set, and a dot when one of them has a problem.
- A simple setting, such as a column, a number or a checkbox, is changed
  right in the node. The others show a summary; the pencil next to it
  opens the setting in a dialog with the field of the form.
- A setting that is a [variable](variables.md#use-a-variable-in-a-setting)
  shows its name with a `$`, such as `$metric`.
- A source shows at its output how many frames it provides: one per
  sample its run filter picks that has every measurement and series the
  metric reads. A sample without the metric gets no frame, so the count
  is the same as in the preview of the source.

## The settings on the right

The panel on the right has three tabs:

- **Node**: the form of the selected node, with every setting. The **?**
  next to a setting opens its help in a new tab; the **?** next to the
  node's type opens the page of the node.
- **Chart**: the **Title** and the **Description** of the chart, and the
  problems of the chart as a whole, such as a missing visualization.
- **Variables**: the [variables](variables.md#define-variables) of the
  chart. The tab shows how many there are.

Selecting a node opens the **Node** tab. **Collapse settings**, the button
at the top right, folds the panel into a narrow bar of icons, which gives
the canvas more room; an icon opens its tab again.

## Problems

The editor checks the chart a moment after each change. The bar at the
top says where it stands:

| Status | Meaning | Save |
|---|---|---|
| `The chart is valid.` | The chart can run. | Yes |
| `2 problems: the chart can be saved but not run.` | The graph is complete, but settings do not fit: an expression with a mistake, a column that the input does not have, a unit that does not fit. | Yes |
| `2 problems: the graph is not complete.` | Something every chart needs is missing: a visualization, a node's input, a known setting, or two nodes have the same name. | No |

A chart with problems can be saved, so that you can save your work and
fix it later; it cannot run until they are fixed. A later change to a
metric can cause problems in a saved chart too.

The problems are shown where they are:

- A node with problems has a red count on the canvas and
  **1 problem** next to it in the list of nodes.
- Each problem is shown under its setting in the form, and in the node on
  the canvas.
- Problems of the chart as a whole are on the **Chart** tab.

![The editor with a bar chart whose Value is empty: the status 1 problem: the chart can be saved but not run, bars marked 1 problem in the list of nodes, and the problem under the setting Value](images/editor-problems.png)

## The preview

The **Preview** below the canvas shows what the selected node produces,
on all runs its sources pick:

- A visualization is drawn as the chart's page draws it.
- Any other node shows its groups and frames as a tree, with the
  attributes and points of each frame. See
  [What a source produces](nodes/source.md#what-a-source-produces) for
  how to read it.

A node can be previewed once it and the nodes it reads have no problems;
otherwise the preview says
`Fix the problems of <node> and of the nodes it reads to preview it.`
Nodes before the visualization can be previewed while the chart has no
visualization yet. Variables without a default need
[values for the preview](variables.md#values-in-the-preview).

Drag the top edge of the preview to make it taller or lower, or focus the
edge and use the arrow keys. The button at its right hides it.

## Save

**Save** saves the chart and opens its page:

- A new chart is created.
- A saved chart gets a new [revision](saved-charts.md#history). Saving
  without changes adds none.

**Save** is off while the graph is not complete. A chart needs a title:
without one, the bar says **Give the chart a title to save it.**, and
**Save** leads to the **Title** field on the **Chart** tab.

**Cancel**, the back link, the side menu and the browser's Back ask
**Discard your changes?** when you changed something. Closing the tab
asks the browser's question.

### When someone else saved the chart

Every save says which revision it was based on. If someone else saved
the chart while you were editing, the save is refused, and nothing is
overwritten:

![The alert Someone else saved this chart in the meantime with the buttons Save as a new chart, Open the latest revision and Copy the spec as JSON](images/editor-conflict.png)

Your changes stay in the editor. Then:

- **Save as a new chart** saves your work as a chart of its own, titled
  `Copy of <title>`.
- **Open the latest revision** shows the chart as the other person saved
  it, in a new tab.
- **Copy the spec as JSON** copies your graph, to apply it to the latest
  revision: open the chart again, click **Edit**, and paste it under
  **Edit as JSON**.

## Edit as JSON

**Edit as JSON** shows the chart as the server reads it: its
[spec](../../../../../../docs/rest/chart-spec.md), with the variables and
every node and setting. You can change it there, or paste a spec, for
example one an AI assistant wrote or one copied from another chart.

![The dialog Spec as JSON with the spec of Load time per device and The spec is valid. below it](images/editor-json.png)

The dialog checks the spec while you type: `The spec is valid.`, the
problems that keep it from running, or why it cannot be saved.
**Apply** puts it into the editor, where you save it as usual. The
**?** opens the reference of the spec.

Positions of nodes are part of the spec but not needed: nodes without one
are laid out by the editor.

A chart whose spec the editor cannot show as a graph opens with
`This chart's spec cannot be shown as a graph.` This happens only when
the spec has a node of a type that this version of the app does not
know.

## Next steps

- [Nodes](index.md#nodes): what each node does, with its settings.
- [Groups and levels](groups-and-levels.md): how nodes arrange frames
  into lines, bars and panels.
- [Variables](variables.md): leave settings open and pick them on the
  chart's page.
- [Saved charts](saved-charts.md): run, export and restore a chart.
