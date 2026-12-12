---
order: 12
---

# Combine

A combine turns several [frames](../../glossary.md#frame) into one, **point
by point**: the first points of all frames give the first point of the
result, the second points the second, and so on. It has two forms:

- **Expressions** compute new columns from the frames of a
  [Match](match.md): a frame and its partners, named by their inputs. This
  is how a chart computes a difference to a reference, `a - b.mean`, or a
  ratio, `a / b.mean`.
- **Functions** merge all frames of a group with a function such as the
  mean or the median, for example the median frame rate of several
  samples at every moment of a series, with a band from the 25th to the
  75th percentile.

![The chart editor with the combine "change" selected: on the canvas the match pairs feeds it and the table follows it; the inspector shows Combine with Expressions; the preview shows 22 frames](images/combine-editor.png)

The examples on this page continue the comparison of
[Match](match.md): each sample of the experiment run (tag `experiment`)
is matched to the mean of the same case in the baseline run (tag
`baseline`) on `macbook-m3-lab-1`, and the combine `change` computes how
much the load time changed.

## Add a combine

In the chart editor, select the node whose frames you want to combine and
click **Combine** under **Add node**. The new combine reads the selected
node and starts with the function `mean`.

- For **expressions**, its input is a match, or a node after a match that
  keeps its groups (such as a [filter](filter.md) or a [sort](sort.md)).
- For **functions**, its input has groups whose frames you want to merge,
  usually from a [Group](group.md). On a flat list of frames, all frames
  become one.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose frames it combines. |
| **Combine with** | yes | **Functions** or **Expressions**. |
| **Expressions** | | For expressions: a list, each with a **name**, an **expression** and an optional **unit**. |
| **Column** | no | For functions: the column to compute with. Empty takes the only column that is not `x` or a count. |
| **Functions** | | For functions: one or more functions, each of which adds a column. |

**Combine with** switches between the two forms. A switch starts the
other form anew: with the function `mean`, or with the expression
`difference = a - b`.

### Expressions

Each expression adds a column of its **name** to the result. Add one with
**Add expression** and remove it with **×**.

![Combine with Expressions, and two expressions: difference = a - b.mean without a unit, and relative = (a - b.mean) / b.mean with the unit %](images/combine-expressions.png)

An expression uses the grammar, the operators and the units of the
[expression language](../../expression-language.md#in-the-chart-editor),
but it computes with the
**inputs of the match** instead of metrics:

| Name | Means |
|---|---|
| `a`, `b` | The only column of an input other than `x`, such as the `y` of a source. An input with several columns needs one of the next form. |
| `b.mean` | A column of an input: here the column `mean` of the partner from input `b`. `a.y` is the same as `a` when `a` has only `y`. |
| `b.param.bandwidth` | A numeric attribute of the partner from input `b`. |
| `param.bandwidth` | A numeric attribute of the frame of `a`, or of its point. |

The functions `abs`, `log10`, `sqrt`, `min`, `max` (of two or more values)
and `clamp` work point by point. Functions over a whole series, such as
`mean(series.fps)`, are not available here; they belong in the metric of a
[source](source.md). Typical expressions:

| Expression | Result per point |
|---|---|
| `a - b.mean` | The difference to the mean of the reference, in the unit of `a`. |
| `(a - b.mean) / b.mean` | The relative change; declare the unit `%` to read it in percent. |
| `a / b.mean` | The ratio: 1 is no change. |
| `abs(a - b.mean)` | The size of the difference, whatever its sign. |
| `a * param.bandwidth` | A column times a parameter, with the unit of both. |

While you type, the field suggests the inputs, their columns and the
attributes. After `b.` it offers the columns of input `b`:

![Expression 1 with "a - b." typed and the suggestions b.mean, b.n and b.n_no_value, each marked column](images/combine-completion.png)

The server checks the expression while you type, as for a metric. Names
that do not exist, an input with several columns written without one, and
units that do not fit are underlined, with the problem below the field:

![Expression 1 with a + b.n, b.n underlined, and the problem '+' needs compatible units, but this is in no unit (dimensionless) and the first operand in "s"](images/combine-problem.png)

**Unit** declares the unit of the result. Without it, the combine works
the unit out from the expression: `a - b.mean` of two values in `s` is in
`s`, and `a / b.mean` has no unit, since `s/s` cancels. A declared unit of the same kind converts
the values: `(a - b.mean) / b.mean` with the unit `%` gives `7.5 %`
instead of `0.075`. Declare a unit where the expression uses parameters or
derived attributes, whose units the editor only knows when the chart runs.

The list of expressions can be **empty**. The combine then only puts the
frames of each group side by side in one frame, for example to draw one
metric against another in a [scatter plot](scatter.md).

If the input has no match, the editor says **The input has no match yet:
expressions name the inputs of a match.**, and the node cannot run.

### Column

For functions: the column whose values the functions compute with. Leave
it empty for the usual case, a frame with one value column, such as the
`y` of a source. Name a column when the frames have several, for example
`mean` after a [Reduce](reduce.md).

### Functions

For functions: each function adds a column of its name. Add one with
**Add function** and remove it with **×**.

![Combine with Functions, an empty Column with its Variable switch, and the function mean, which adds the column mean](images/combine-functions.png)

| Function | Column | Result per point |
|---|---|---|
| `mean` | `mean` | The mean of the values of all frames at this point. |
| `median` | `median` | The median. |
| `min`, `max` | `min`, `max` | The lowest and the highest value. |
| `sum` | `sum` | The sum. |
| `percentile` | `p25` for `p` 25 | The percentile `p`, linearly interpolated. |
| `count` | `count` | How many frames have a value here. |

The columns `n` (how many frames have a value at the point) and
`n_no_value` (how many have no value) are always added, so every
result says how many values it rests on. **No value** is counted, never
computed with. In the baseline run, the derived metric
`derived.time_to_full` of `city-block.glb` with `meshopt` at 20 Mbit/s has
no value, 37.6 s and 36.2 s: their mean is 36.9 s, with `n` 2 and
`n_no_value` 1. Statistics such as the standard deviation, which
need the values of each frame, belong to [Reduce](reduce.md).

> **Tip:** To merge the samples of each case and run into one frame, group
> by `case` and `run.id` first, then combine. Without the `run.id`,
> samples of different runs end up in one mean.

## What a combine produces

**Expressions** turn each group of the match into one frame:

- The **columns** are those of the inputs, named after them (`a`,
  `b.mean`, `b.n`, …), and one per expression. `x` stays where the frames
  have one.
- The **attributes** are those of the frame of `a`. Those of each partner
  are kept under its name: `b.run.id`, `b.sut.commit`. A later
  [table](table.md) can show both, and mark where they differ.
- The level of the match disappears; groups that `a` had before the match
  stay.

![The preview of the combine: Shared by all 22 frames, then Frame 1 with the attributes of the experiment sample and those of the baseline as b.case_execution.id, b.param.bandwidth and so on, and the columns a 9.006 s, b.mean 8.376 s, b.n 3, b.n_no_value 0, difference 0.630 s and relative 7.53 %](images/combine-preview.png)

A partner that is missing (after **Keep** in the match) or a value that is
missing gives **no value** in every expression that needs it: a
difference to nothing is not computable.

**Functions** turn every innermost group into one frame, with the columns
of the functions, `n` and `n_no_value`, and `x` where the frames have it.
The level of the group disappears. The new frame keeps the attributes that
all its frames share: after a group by `case`, the case and the run, but
no `sample.id`.

### Points that line up

A combine never guesses which points belong together. It lines them up
when:

- the frames have **the same `x` values** (in the same unit, or equal after
  converting it), or
- the frames have **no `x` and the same number of points**.

A frame with **one point and no `x`**, such as a mean, applies to every
point of the others, as a single number does in an expression. So a
series in `a` can be compared with one mean in `b`: `a - b.mean` subtracts
the mean from every point of the series. A frame without points gives no
value at every point.

Frames whose points do not line up, such as series with different `x`,
stop the chart. Put them on a common grid with a [Resample](resample.md)
before the match (or before the group, for functions):

![The preview with the error The chart run failed, at node change: the frame of a and the frame of b do not line up point by point: one has 50 points, the other 161; put them on a common grid with a resample node first](images/combine-resample.png)

## Use variables

With functions, the **Column** can be a variable of the type attribute.
The functions, the expressions and their units take no variable. See
[Variables](../variables.md).

## Limits

- Expressions need a match before them; functions cannot follow a match
  directly (combine its inputs with expressions first).
- Expressions compute with numbers: an attribute that is a text or a time,
  such as `b.run.started_at`, is rejected.
- Units that do not fit an expression stop the chart instead of giving no
  value, which would look like a missing value.

## In the chart's JSON

The combine of the example with expressions:

```json
{
  "id": "change",
  "type": "combine",
  "input": "pairs",
  "expressions": [
    { "name": "difference", "expression": "a - b.mean" },
    { "name": "relative", "expression": "(a - b.mean) / b.mean", "unit": "%" }
  ]
}
```

A combine with functions, which turns the frame rate series of the samples
of each case and run into a median with a band:

```json
{
  "id": "band",
  "type": "combine",
  "input": "per_case_and_run",
  "functions": [
    "median",
    { "function": "percentile", "p": 25 },
    { "function": "percentile", "p": 75 }
  ]
}
```

`column` names the column for the functions, for example
`"column": "mean"`. The whole example of the comparison is on the page
[Match](match.md).

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- A [Table](table.md) shows the values and the differences side by side.
- A [Line chart](line.md) draws a difference over time, or a median with
  its band.
- [Filter](filter.md) keeps the points whose difference is large, for
  example those with `relative` above 5, in the unit `%` of the column.
- A [Single value](value.md#compare-with) shows a value against its
  reference.
- [Groups and levels](../groups-and-levels.md#merging-works-per-innermost-group)
  explains which frames are merged together.
