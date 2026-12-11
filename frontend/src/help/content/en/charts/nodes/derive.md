---
order: 3
---

# Derive

A derive computes a new **attribute** for every
[frame](../../glossary.md#frame) from the numeric attributes it already
has, such as its parameters. The new attribute is called `attr.<name>`.
The frames, their points and their order stay as they are; each frame only
gains one attribute.

Use a derive when a chart needs a number that the harness did not upload as
a parameter, for example the area of a viewport from its width and height,
or the bandwidth in another unit. Later nodes use the new attribute like
any other: a [filter](filter.md) can test it, a [group](group.md) or
[sort](sort.md) can use it as a key, and a chart can put it on an axis.

A derive computes with **attributes**, not with
[metrics](../../glossary.md#metric). To compute with measured values,
write the expression into the metric of the [source](source.md), or use a
[derived metric](../../derived-metrics.md).

## Add a derive

Select the node whose frames need the attribute, then click **Derive**
under **Add node** in the list on the left. The new node reads the
selected node. A new derive is named `value` and has no expression yet, so
it shows a problem until you enter one.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose frames get the attribute. |
| **Name** | yes | The name of the new attribute; it becomes `attr.<name>`. |
| **Expression** | yes | How to compute it from numeric attributes. |
| **Unit** | no | The unit of the result. Empty: the unit that the expression gives. |

On the canvas, the node shows the name and the expression; **Unit** is in
the section **Units**.

![The settings of a derive: Name usable, Expression param.bandwidth * 0.85 and Unit MB/s](images/derive-settings.png)

### Name

Letters, digits and `_`, starting with a letter, such as `usable` or
`frame_area`. The attribute is `attr.<name>`: `attr.usable` here.

| Problem | What to do |
|---|---|
| "…" is not a name: use letters, digits and _, starting with a letter | Remove spaces, dots and other characters. |
| the attribute attr.… exists already | An earlier derive in the chain made an attribute of that name. Choose another name. |

### Expression

The expression uses the [expression
language](../../expression-language.md#in-the-chart-editor) of derived
metrics:
numbers, `+`, `-`, `*`, `/`, `^`,
parentheses and a few functions. Its names are **numeric attributes** of
the frame:

- parameters, such as `param.bandwidth`;
- other numbers among the attributes, such as `sample.repetition` or
  `scenario.version`;
- attributes of earlier derives, such as `attr.usable`.

Only these functions are allowed:

| Function | Result |
|---|---|
| `abs(a)` | The absolute value. |
| `sqrt(a)` | The square root. Its unit must be a square, such as in `sqrt(param.width * param.height)`. |
| `log10(a)` | The logarithm to base 10, without a unit. |
| `min(a, b, …)`, `max(a, b, …)` | The smallest or largest of 2 to 16 values. |
| `clamp(a, low, high)` | `a`, kept between `low` and `high`. |

Units follow the rules of derived metrics: a parameter keeps the unit it
was uploaded with, `*` and `/` combine units, and a number without a unit
adapts to its context. In `param.bandwidth * 0.85` the result is in
Mbit/s, and in `param.bandwidth + 1` the `1` is read as 1 Mbit/s. Give a
number a unit in square brackets where it matters: `param.bandwidth - 5[Mbit/s]`.

While you type, the field suggests the functions and the numeric
attributes of the input: ids, times, texts and yes/no values are left out,
as a derive cannot compute with them. After `param.` it suggests the
parameters that are numbers in some test case, such as `param.bandwidth`.

![The Expression field with "sample." typed and the suggestions sample.id, sample.repetition and sample.warmup](images/derive-completion.png)

The server checks the expression while you type, and the editor underlines
what is wrong:

| Problem | What to do |
|---|---|
| … is not an attribute; this expression computes with attributes such as param.width, not with metrics | A metric (`load_time`) or a column (`y`) cannot be used here. Compute with metrics in the source. |
| series.<name> is a metric … / derived.<name> is a metric … | The same, for series and derived metrics. |
| … is not a number; derive computes with numeric attributes | The attribute is a text, a time or a list, such as `run.started_at` or `device.name`. |
| … is not a function of attributes; use abs, log10, sqrt, min, max, clamp | Functions of series and statistics, such as `mean`, are not available here. |
| max takes 2 to 16 arguments, not 1 | `min` and `max` compare values; give them at least two. |
| the expression is empty | Enter an expression. |

![The Expression field with load_time * 0.85, load_time underlined in red, and the problem that load_time is not an attribute](images/derive-problem.png)

#### Frames that do not get the attribute

The units and types of parameters and derived attributes come from the
data, so the editor cannot check them in advance. When the chart runs, the
expression is evaluated for each frame. A frame **does not get the
attribute** when:

- it lacks an attribute of the expression, for example a parameter that
  its case does not have, or a name with a typo after `param.`;
- an attribute is not a number there, such as `param.pipeline`, which is
  a text;
- the units do not fit, for example `sqrt(param.bandwidth)` or a
  **Unit** that the result does not convert to;
- the result has no value, for example a division by zero.

If **no frame** gets the attribute, the run fails with a problem on the
derive that names the most common reason and how many frames it hit, for
example "no frame gets attr.usable: param.bandwith is missing in all 12
frames". A declared **Unit** that the result does not convert to is
reported on **Unit**, everything else on **Expression**. The preview of
the node shows the same problem.

If only **some** frames get it, the others are left without it, and no
problem is reported: cases with and without a parameter can be mixed on
purpose. Look at the attributes in the preview to check that the frames
got it. Later nodes treat a missing attribute as missing: a filter
condition on it is never met, and a group puts these frames into a group
of their own.

### Unit

**Unit** converts the result to this unit. With
`param.bandwidth * 0.85` and the unit `MB/s`, a bandwidth of 100 Mbit/s
gives `attr.usable` 10.625 MB/s. Leave it empty to keep the unit that the
expression gives.

Declare a unit when the result depends on parameters or other derived
attributes and a later node needs to know its unit before the chart runs.
If the editor can tell that the expression and the unit do not fit, it
reports this, for example "the expression is in no unit (dimensionless),
which cannot be converted to the declared unit "s"".

## What a derive produces

The frames of its input in the same tree, each with the new attribute
`attr.<name>` where it could be computed. The points and columns do not
change.

Where points have attributes of their own, after a [reduce](reduce.md) or
a [concatenate](concatenate.md), each point gets its own value instead.

On the seeded data, the derive of the screenshots reads the 19 load times
of the latest run. The frames at 100 Mbit/s get `attr.usable` 10.625 MB/s,
those at 20 Mbit/s 2.125 MB/s.

![The preview of the derive: Shared by all 19 frames, then Frame 1 with the attributes attr.usable 10.625 MB/s and param.bandwidth 100 Mbit/s, and its one point, y 8.15 s](images/derive-preview.png)

## Use variables

The settings of a derive take no variables.

## In the chart's JSON

```json
{
  "id": "rate",
  "type": "derive",
  "input": "loads",
  "name": "usable",
  "expression": "param.bandwidth * 0.85",
  "unit": "MB/s"
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Filter](filter.md) keeps the frames whose new attribute meets a
  condition, such as `attr.usable > 5`.
- [Group](group.md) and [Sort](sort.md) use it as a key.
- A [scatter plot](scatter.md) or [line chart](line.md) can put it on an
  axis.
