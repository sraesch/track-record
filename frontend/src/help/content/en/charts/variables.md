---
order: 40
---

# Variables

A chart can leave settings open and get their values when it runs, for example the device to show.

A **variable** is a named value that stands in for a setting of a node. The
chart stores the variable, not the value. Whoever looks at the chart picks
the value above it, and the chart runs again with it. One chart can then
show any device, branch or [metric](../glossary.md#metric) without being
copied or changed.

Typical uses:

- **One chart for many cases.** A trend of `load_time` whose client device
  is a variable shows every device, one at a time.
- **A chart for any metric.** The [built-in charts](../built-in-charts/index.md) **Trends**, **Compare**
  and **Series** are charts like this: their metric, run filter, units, the
  confidence and which statistic is drawn are all variables.
- **Dashboards.** A dashboard has variables of its own and passes their
  values to the charts it places, so that one choice changes all of them.

A variable only replaces a value. It cannot add or remove nodes,
connections, conditions or functions.

## Define variables

Variables belong to the whole chart. In the chart editor, open the
**Variables** tab on the right. The number on the tab counts the
variables of the chart.

![The Variables tab with four variables: device of type text with the default pixel-8-lab-1, metric of type metric without a default, split, a list of attributes with the default device.name, and unit of type text, optional](images/variables-tab.png)

Click **Add variable** to add one. It starts as a text named after its
place in the list, such as `var5` for the fifth. Each variable has:

| Field | What it does |
|---|---|
| **Name** | How settings and the address refer to it. Letters, digits, `_` and `-` only. |
| **Type** | What kind of value it holds; see [Types](#types). |
| **A list** | The variable holds a list of values of its type instead of one. |
| **Optional** | The chart may run without a value; the settings it stands for are then left out. An optional variable has no default. |
| **Default** | The value the chart runs with when nobody chooses another one. |

The trash icon next to a variable removes it.

### Types

| Type | A value is | Example |
|---|---|---|
| **text** | Any text. | `pixel-8-lab-1` |
| **number** | A number. | `0.95` |
| **yes or no** | A checkbox: on or off. | `true` |
| **time** | A date and time, typed in your local time. | `2026-11-01T00:00:00Z` |
| **metric** | A metric expression in the [expression language](../expression-language.md), as in the metric of a [source](nodes/source.md). The field suggests the names of metrics and derived metrics. | `load_time`, `max(series.fps)` |
| **run filter** | A whole run filter: a list of conditions, as in a source. | Suite `streaming-nightly`, Latest runs `10` |
| **attribute** | The name of an attribute or a column. | `device.name`, `mean` |

With **A list**, the default field takes several values: press Enter after
each one. A list of run filters takes one filter per line, written as JSON.

A time is shown in your local time and kept in UTC, so the chart means the
same moment for everyone.

### Default and optional

A variable with a **default** never stops the chart from running: without
another value, the default is used. Leave the default empty to make the
value required: the chart then asks for it before it runs.

**Optional** is for settings that may be missing. Without a value, the
setting is left out of the chart as if it were not there, for example
the **Unit** of a source, which then keeps the unit of the metric. The
built-in charts use this for their units and for the range of
[Resample](nodes/resample.md). A source's **Run filter**, and each of its
fields, can be left out too: an optional variable `branch` on **Branch**
reads every branch until the viewer picks one. Only settings that can be
left out take an optional variable; a required setting such as **Metric**,
the **x** of a chart or the value of a condition reports
`variable "metric" is optional, but the setting needs a value`.

Changing the type, **A list** or **Optional** clears the default, since the
old one may not fit any more.

### Rename and remove

A new name takes effect when you leave the field or press Enter, and every
setting that uses the variable follows it. Escape puts the old name back.
A name that has the wrong characters (`Letters, digits, _ and - only.`) or
belongs to another variable (`Another variable has this name.`) is not
taken.

Removing a variable does **not** change the settings that use it. They keep
its name and report `there is no variable "device"` until you choose
another variable, turn their switch off or add the variable again. The
chart can still be saved, but it cannot run.

## Use a variable in a setting

Every setting that a variable can stand for has a **Variable** switch next
to it, on the **Node** tab. Turn it on and choose the variable in the list
that takes the place of the field. [Use variables](nodes/source.md#use-variables)
on the Source page shows this step by step.

The list only offers variables of a type that fits the setting. Here
**Unit of x** takes text, so the list has the two text variables of the
chart, `device` and `unit`, but not `metric` or `split`:

![The setting Unit of x with its Variable switch on and the list of variables open: device and unit](images/variables-switch.png)

If the chart has no variable that fits, the list is empty and the setting
reports a problem: add a variable on the **Variables** tab first. Turning the switch off again leaves the setting
empty (or unset, if it can be left out); the value it had before is not
kept.

On the canvas, a setting that is a variable shows its name with a `$`, such
as `$metric`. A simple setting that the chart has a fitting variable for
also gets a small **(x)** button, **Use a variable for …**, which opens the
setting in a dialog with its switch.

![The Source node on the canvas with Metric $metric and Unit $unit, and the (x) button next to the empty Unit of x](images/variables-node.png)

### Which settings take a variable

| Node | Setting | Type of the variable |
|---|---|---|
| [Source](nodes/source.md) | **Metric** | metric |
| | **Run filter** (the whole filter) | run filter |
| | A condition of the run filter | the type of its field: number for **Latest runs**, **Started within days** and **Shared environment**; time for **Started after** and **Started before**; a list of text for **Status**, **Tags**, **Parameters** and **Run IDs**; text for all others |
| | **Include warmup samples** | yes or no |
| | **Unit**, **Unit of x** | text |
| [Filter](nodes/filter.md) | **Value** of each condition | text, number, yes or no, or time |
| [Group](nodes/group.md) | **By**, **Except** | list of attributes |
| [Select latest](nodes/select-latest.md) | **Runs** | number |
| [Resample](nodes/resample.md) | **From**, **To**, **Points** | number |
| | **Interpolation** | text: `linear` or `step` |
| [Match](nodes/match.md) | **Except** or **Only**, as **Key** chooses | list of attributes |
| [Reduce](nodes/reduce.md) | **Column** | attribute |
| | **Confidence** | number |
| [Combine](nodes/combine.md) | **Column** (with functions) | attribute |
| [Line chart](nodes/line.md) | **x**, **y**, **Low**, **High** | attribute |
| | **Mark changes of** | list of attributes |
| [Scatter plot](nodes/scatter.md), [Bar chart](nodes/bar.md), [Box plot](nodes/box.md), [Heatmap](nodes/heatmap.md), [Single value](nodes/value.md) | Each role (**x**, **y**, **Category**, **Value**, **Compare with**) | attribute |
| [Table](nodes/table.md) | **Columns**, **Mark differences to the partner in** | list of attributes |
| | **Across** | attribute |
| Every chart | **Unit of …** of an axis | text |

Settings that shape the graph never take a variable: ids and inputs, the
attribute and operator of a condition, functions, expressions of
[Derive](nodes/derive.md) and [Combine](nodes/combine.md), sort keys, group
levels, and choices such as **Applies to**, **Target**, **Frames without a
partner**, **Show annotations** and the log scale of an axis.

### Entries of a list of attributes

A list of attributes, such as **By** of a group, can also mix fixed names
with variables. Under **Add a variable to By**, pick a variable that is a
list of attributes; it appears as an entry, here `variable split`, and
stands for all of its items. With `split` set to `device.name`, the group
below splits by `case` and `device.name`; with `split` set to the empty
list, by `case` alone.

![The By setting of a group with the entries case and "variable split", the field Add to By and the list Add a variable to By](images/variables-list-entry.png)

The switch next to **By** instead replaces the whole list with one
variable.

### Problems

The editor checks variables as it checks every setting. The chart can be
saved with these problems, but it cannot run until they are fixed:

| Problem | Why |
|---|---|
| `there is no variable "device"` | The setting names a variable the chart does not have (any more). |
| `variable "device" is number, but the setting takes text` | The type of the variable was changed after it was chosen. |
| `variable "metric" is optional, but the setting needs a value` | The setting cannot be left out. |

![The run filter of a source whose Client device names the variable device, which the chart no longer has: the condition shows "there is no variable "device""](images/variables-problem.png)

Settings that depend on a variable are checked with its default. Without a
default, what depends on it, such as the columns after a metric that is a
variable, is only known when the chart runs.

## Values in the preview

The **Preview** below the graph runs the selected node with the defaults.
For a required variable, one without a default that is not optional, it
asks for a value under **Values for the preview** and shows `Enter values
for the variables without a default to preview.` until you give one.
These values are only for the preview; they are not saved with the chart.

![The preview with Values for the preview: metric set to load_time, and below it the result: Shared by all 203 frames, then Frame 1](images/variables-preview.png)

To preview with a value other than a default, change the default for a
moment.

## Choose values on a chart's page

When a chart has variables, its page shows a **Variables** form above the
result, with a field for each variable, labeled with its name and filled
with its default. Required ones are marked with `*`. Change the values and
click **Apply**, or press Enter in a field, to run the chart again.

The built-in chart **Trends** works this way. Here its run filter and
metric were chosen; the other variables keep their defaults:

![The Variables form of the Trends chart: filter with Suite streaming-nightly, Client device pixel-8-lab-1 and Latest runs 10, metric load_time, and the other variables (unit, include_warmup, x, reference_run, confidence, y, low, high) with their defaults, then Apply and Reset to defaults](images/variables-chart-page.png)

- **Reset to defaults** removes all chosen values, so every variable takes
  its default again. It appears once a value was applied.
- Until every required variable has a value, the chart does not run and
  says `Enter a value for metric above and Apply to run the chart.`
- **Export** writes the data of the chart with the values of the page.

## Values in the address

The values you apply are kept in the address of the page, so the link
shows the chart with the same values, and the browser's Back button goes
back to the values before. Each value is a parameter `v.<name>`:

| Value | In the address |
|---|---|
| Text, number, metric, attribute | `?v.device=pixel-8-lab-1`, `?v.confidence=0.9` |
| Yes or no | `?v.include_warmup=true` |
| Time | `?v.since=2026-11-01T00:00:00Z` (RFC 3339) |
| A list | The parameter once per item: `?v.split=case&v.split=device.name`. One empty parameter, `?v.split=`, is the empty list. |
| Run filter | One parameter per condition, `v.<name>.<field>`: `?v.filter.suite=streaming-nightly&v.filter.latest_runs=10`. `?v.filter=` alone is the filter without conditions. |
| A list of run filters | Each filter as JSON, once per filter. |

A value equal to the default is left out of the address, so a chart with
only defaults has a short link. The address of the Trends chart in the
picture above is:

```text
/trends?v.filter.suite=streaming-nightly&v.filter.client_device=pixel-8-lab-1&v.filter.latest_runs=10&v.metric=load_time
```

A value in the address that does not fit its variable, such as
`?v.confidence=abc`, is marked in the form (`"abc" is not a number.`), and
the chart does not run until you correct it: `These values in the URL do
not fit their variable: confidence. Correct them in the form above.`

A link always shows the **current** definition of the chart with these
values. A chart that is not saved yet has no address. How each type of
value is written is in the chart spec, under
[Values in the URL](../../../../../../docs/rest/chart-spec.md#values-in-the-url).

## Variables on a dashboard

[Dashboards](../dashboards.md) explains dashboards as a whole. A
dashboard has variables of its own, defined while you edit it: a name, a type, **List** and an optional **Default**, as for a chart
(dashboard variables cannot be optional). Their form appears at the top of
the dashboard and works like the one of a chart: **Apply** runs every chart
again, and the values are kept in the address of the dashboard in the same
way.

Each placed chart gets the values of its variables from the dashboard. Edit
the dashboard and select a chart to choose, for each of its variables,
**Value of …**:

| Choice | The chart's variable gets |
|---|---|
| **The dashboard variable of the same name** | The value of the dashboard variable with the same name. This is what happens unless you choose otherwise, so variables that are named alike are connected without any setup. |
| **The chart's default** | The chart's own default. Offered instead of the choice above when the dashboard has no variable of that name. **None (the chart needs one)** and **None (optional: left out)** say the same for a variable without a default. |
| **Dashboard variable …** | The value of another dashboard variable, for example one `device` variable of the dashboard for two charts that call it `client` and `reference_device`. |
| **A fixed value** | A value you enter here, the same whatever is chosen above the dashboard. A chart placed twice can show two fixed devices side by side. |

A dashboard variable gives its value from the address, else its default.
If it has neither, the chart that takes it waits for a value, like a chart
with a required variable.

The dashboard checks that the values fit the charts: a dashboard variable
must have a type that fits the chart's variable, and a chart's required
variable needs a value from somewhere. Where they do not fit, the dashboard
shows **Some charts do not get the values they need** with the details,
and a chart that lacks a required value says which one instead of running.
A chart may change after the
dashboard is saved, so this is checked whenever the dashboard is shown.

The title of each chart on a dashboard links to the chart's own page with
the values it gets there, so you can open one chart with the same choice.

## In the chart's JSON

**Edit as JSON** shows the variables at the top of the spec and every
setting that uses one as `{"var": "<name>"}`. The chart of the pictures on
this page:

```json
{
  "format": 1,
  "variables": [
    { "name": "device", "type": "text", "default": "pixel-8-lab-1" },
    { "name": "metric", "type": "metric" },
    { "name": "split", "type": "attribute", "list": true, "default": ["device.name"] },
    { "name": "unit", "type": "text", "optional": true }
  ],
  "nodes": [
    {
      "id": "loads",
      "type": "source",
      "metric": { "var": "metric" },
      "unit": { "var": "unit" },
      "filter": {
        "latest_runs": 10,
        "suite": "streaming-nightly",
        "triggered_by": "nightly",
        "client_device": { "var": "device" }
      }
    },
    { "id": "lines", "type": "group", "input": "loads", "by": ["case", { "var": "split" }] },
    { "id": "scatter", "type": "scatter", "input": "lines", "x": "run.started_at", "y": "y" }
  ]
}
```

The [chart spec](../../../../../../docs/rest/chart-spec.md#variables) describes the JSON of
variables, as the server, the REST API and MCP read it.

## Next steps

- [Source](nodes/source.md) is where most variables are used: the metric,
  the run filter and its conditions.
- [Charts](index.md) lists every node; [the chart editor](editor.md)
  explains the workspace they are built in.
- [Visualizations](visualizations.md) describes the roles and axes that
  variables can choose.
