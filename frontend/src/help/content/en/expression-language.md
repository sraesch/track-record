---
order: 24
---

# Expression language

Track Record computes new values from your results with **expressions**,
such as `bytes_transferred / load_time` or `max(series.fps)`. The same
small language is used everywhere:

- in [derived metrics](derived-metrics.md), which give an expression a
  name;
- in the **Metric** of a chart [source](charts/nodes/source.md#metric) and
  in [**Trends**, **Compare** and **Series**](built-in-charts/index.md);
- in the [derive](charts/nodes/derive.md#expression) and
  [combine](charts/nodes/combine.md#expressions) nodes of the chart
  editor, with other names (see [In the chart editor](#in-the-chart-editor));
- in the REST API and MCP, which check and evaluate expressions.

An expression works **within one [sample](glossary.md#sample)**: it
combines the measurements and series of that sample, never values of other
samples or runs. Relate runs to each other in a [chart](charts/index.md)
instead.

The language is deliberately small and safe: numbers, names, arithmetic
and a fixed set of functions. There are no variables, loops or
conditions, and an expression can never read or change anything else.

## A first example

```text
bytes_transferred / load_time
```

reads two measurements of the sample, `bytes_transferred` in `B` and
`load_time` in `s`, and divides them. The result is a throughput in `B/s`,
which a derived metric can show in `Mbit/s`: the units are worked out and
converted for you (see [Units](#units)).

```text
mean(series.fps, from=derived.time_to_90)
```

is the mean frame rate of the sample, counted from the moment the derived
metric `time_to_90` says that 90 % of the model was loaded. This is the
seeded derived metric `steady_fps`.

## Names

A name refers to a value of the same sample:

| You write | It means |
|---|---|
| `load_time` | The uploaded **measurement** `load_time`: one number per sample. |
| `series.fps` | The uploaded **series** `fps`: many points per sample, such as the frame rate over time. |
| `derived.throughput` | The [derived metric](derived-metrics.md) `throughput`, with the definition it has now. |
| `` `load time (cold)` `` | A name with spaces or other characters, in backticks. Also after a prefix: `` series.`frame time` ``, `` derived.`90th` ``. |

A plain name starts with a letter or `_` and goes on with letters, digits
and `_`. Any other name goes in backticks.

A [metric](glossary.md#metric) is either measured once per sample or
uploaded as a series, so write each one the way it was uploaded: `load_time`
alone, but `series.fps` with the prefix. The prefixes keep meanings apart:
`derived.` is always needed for a derived metric, so a metric uploaded
later under the same name cannot change what an expression means.

A metric of the type true/false reads as `1` (true) or `0` (false), so
`load_complete * 100` is the share of complete loads in percent once you
average it.

## Numbers and operators

- **Numbers** are written as `42`, `0.5` or `1e6`.
- A number can carry a **unit** in square brackets: `500[ms]`, `2[s]`,
  `8[bit]`. A number without a unit adapts to where it stands (see
  [Units](#units)).
- **Operators** are `+`, `-`, `*`, `/` and `^` (power). `^` binds tightest,
  then a leading minus, then `*` and `/`, then `+` and `-`. So
  `-2^2` is `-(2^2)`, which is `-4`.
- **Parentheses** group: `(a + b) / 2`.

## Scalars and series

Every expression gives either **one value per sample** (a scalar) or **a
series per sample**. Which one depends on what it reads:

| Expression | Result |
|---|---|
| `load_time` | One value per sample. |
| `series.fps` | A series per sample: the frame rate over time. |
| `max(series.fps)` | One value per sample: the highest frame rate. |
| `series.fps * 2` | A series per sample: every point doubled. |
| `moving_avg(series.fps, 1[s])` | A series per sample: the frame rate smoothed over one second. |

Arithmetic with a series works **point by point**. A number or a scalar
applies to every point: `series.fps - 30` subtracts 30 from each point.
Two series can be combined only when they have the same x values (after
converting their units); otherwise the sample gets an
[error](#no-value-missing-and-errors).

A series has an x and a y for every point. Its x is a **dimension** with a
unit, such as the time in `s` since the start of the sample, and x never
decreases (it can repeat, which is a jump).

## Functions

A function is written with its arguments in parentheses:
`max(series.fps)`, `clamp(load_time, 0, 10[s])`. Some take **named
arguments**, which come after the others: `mean(series.fps, from=2[s],
to=5[s])`. The [Reference](#write-an-expression-in-the-app) beside every
expression field lists them all.

### Point by point

These work on numbers, and on series point by point:

| Function | Result |
|---|---|
| `abs(x)` | The absolute value. |
| `sqrt(x)` | The square root. The unit must be a square, such as `ms^2`. |
| `log10(x)` | The logarithm to base 10, without a unit. |
| `min(a, b, …)`, `max(a, b, …)` | The smallest or largest of 2 to 16 values, point by point. |
| `clamp(x, low, high)` | `x`, kept between `low` and `high`. |

`min` and `max` with **one** argument are something else: they reduce a
series to one value (next section).

### From a series to one value

These turn a series into one value per sample:

| Function | Result |
|---|---|
| `min(s)`, `max(s)` | The smallest or largest y. |
| `mean(s)` | The mean y. |
| `auc(s)` | The area under the curve, in the unit of y times the unit of x. A power series in `W` over `s` gives an energy in `W·s`, which converts to `J`. |
| `time_to(s, threshold)` | The first x where y reaches the threshold, in the unit of x. **No value** if it never does. |

They take named arguments:

- `from=` and `to=` limit the points to the x values in between, for
  example `max(series.fps, from=2[s])` for the peak after the first two
  seconds. They are numbers or measurements of the same sample:
  `from=time_to_first_frame` or `from=derived.time_to_90`. A number without
  a unit is read in the unit of x.
- `interp=linear` (the default) draws straight lines between the points,
  and there is no value outside the series. `interp=step` holds each value
  until the next point and beyond the last one, as for a counter or a
  setting. `auc` and `time_to` take it.

`time_to` gives the **position** on the x axis, for example the seconds
since the start of the sample, not the time since `from`. For a duration,
subtract the start: `time_to(series.loaded, 90, from=time_to_first_frame) - time_to_first_frame`.

### From a series to another series

| Function | Result |
|---|---|
| `rate(s)` | The change of y per x: the slope between each point and the one before, in the unit of y per unit of x. |
| `cumsum(s)` | The running total of y. |
| `moving_avg(s, window)` | The mean over the window before each point, in units of x: `moving_avg(series.fps, 1[s])`. |
| `log10_x(s)` | The same points with the logarithm of x, for a series over a range that spans powers of ten. Points with x of 0 or less are left out. |
| `rekey(s, by)` | `s` drawn over the values of another series `by` of the sample instead of x, such as the frame rate over the percentage loaded: `rekey(series.fps, series.loaded)`. Takes `interp=`. Fails if the new x would decrease. |

## Units

Every value has a unit, and the language checks that they fit. Units come
from the [unit catalogue](metrics.md#the-unit-catalogue),
which knows how to convert, for example, `s` to `ms` or `B/s` to `Mbit/s`.

- `+` and `-` (and the point-by-point `min`, `max` and `clamp`) need units
  that convert into each other. The result has the unit of the first one:
  `time_to_first_frame + load_time` is in `ms`, because
  `time_to_first_frame` is.
- `*` and `/` combine units: `bytes_transferred / load_time` is in `B/s`.
  Equal units cancel, so `load_time / load_time` has no unit, and
  `load_time * load_time` is in `s^2`.
- `^` needs a whole number as the exponent (`load_time ^ 2`), unless the
  base has no unit, and `sqrt` needs a unit that is a square:
  `sqrt(load_time * load_time)` is in `s`, but `sqrt(load_time)` is
  rejected.
- A number **without a unit adapts**: in `load_time + 1` the `1` is 1 s,
  the unit of `load_time`; in `bytes_transferred / 1000` it is a plain
  factor and the result stays in `B`. Write the unit where it matters:
  `clamp(load_time, 0, 10[s])`.
- A derived metric and a chart source can **convert** the result to
  another unit of the same kind, such as `B/s` to `Mbit/s`. Units outside
  the catalogue are allowed, but they convert only to themselves.

Units are checked while you type, and again for every sample when the
expression is evaluated, because the x unit of a series may differ between
uploads.

## No value, missing and errors

An expression does not always give a number. There are three cases, and
they mean different things:

- **No value**: the expression has no result for this sample, on purpose.
  A threshold that was never reached (`time_to(series.loaded, 99.9)` of a
  load that did not finish), a division by zero, the square root of a
  negative number. No value is a **result**, not missing data: it is
  shown, counted, and anything computed from it has no value too.
- **Missing**: the sample lacks a measurement or series that the
  expression reads, because the harness did not upload it. Such samples
  are left out of analysis.
- **Error**: the inputs do not fit the expression in this sample, for
  example two series with different x values in one sum, or units that do
  not convert.

In the seeded data, `city-block.glb` on `pixel-8-lab-1` at 20 Mbit/s
never finishes loading. Its samples have no value for
`derived.time_to_full`, and they miss `load_time`, which the harness
measures only when loading finishes; so `derived.throughput`, which reads
`load_time`, is missing there. The page of a case execution shows both
(see [Derived metrics](derived-metrics.md#on-a-case-execution)).

## Write an expression in the app

Every field that takes an expression helps you write it:

- **Suggestions.** While you type, the field suggests what fits at the
  cursor: metrics, series, derived metrics and functions, each with its
  unit. **Ctrl+Space** opens them anywhere. Pick one with the arrow keys
  and Enter: a series comes with `series.`, a derived metric with
  `derived.`.
- **Details.** Point at a name or a function in the expression to see what
  it is.
- **Reference.** The **Reference** button above the field opens a panel
  with everything an expression can use: the metrics, series and derived
  metrics that exist with their units, the functions and the syntax.
  Search it, and click an entry to insert it at the cursor.
- **Checks.** The server checks the expression while you type. What is
  wrong is underlined, and the problems are listed below the field. A
  metric that was uploaded as a series but written without `series.` gets
  a button that fixes it.

![The Reference panel of an expression, with the tabs Metrics, Series, Derived, Functions and Syntax, on the tab Functions: abs, log10, sqrt, min and max with their arguments and what they do](images/expression-language-reference.png)

The **Metric** of a chart [source](charts/nodes/source.md#metric) has the
same help. Fields for the value of a variable of the type **metric**
suggest the names of metrics and derived metrics.

### Problems the check reports

| Problem | What to do |
|---|---|
| unknown metric load_tme | Check the spelling. Derived metrics need `derived.`, series need `series.`. |
| unknown derived metric … | No derived metric has this name. |
| max needs a series here, e.g. series.\<name> | A function of one series got a measurement; write `series.fps`, not `fps`. |
| '+' needs compatible units, but this is in "s" and the first operand in "fps" | You add or compare values of different kinds. Check the names, or convert with `*` and `/`. |
| the expression is in "B/s", which cannot be converted to the declared unit "s" | The declared **Unit** does not fit the result. |
| an exponent cannot have a unit, but this is in "count" | Use a number after `^`. |
| mean has no argument frm; named arguments: from, to | Check the spelling of named arguments. |
| unknown function foo; available: … | The message lists the functions you can use. |
| expected ',' or ')', found end of expression | A parenthesis or an argument is missing. |
| … a derived metric cannot use itself | The expression refers to the derived metric it defines, perhaps through another one. |

![The expression max(fps) + load_time of a new derived metric: fps is underlined, a note says fps is stored as a series and is written as series.fps with the button Use series.fps, and the problem max needs a series here](images/expression-language-problem.png)

## In the chart editor

Two nodes of the chart editor compute with the same operators, units and
point-by-point functions, but read other names, because they work on what
the chart has already read rather than on a sample:

| Where | Names | Functions |
|---|---|---|
| **Metric** of a [source](charts/nodes/source.md#metric), metric variables, derived metrics | Measurements, `series.<name>`, `derived.<name>` | All |
| **Expression** of a [derive](charts/nodes/derive.md#expression) | Numeric attributes of the frame, such as `param.bandwidth`, `sample.repetition` or `attr.<name>` | `abs`, `sqrt`, `log10`, `min`, `max` (2 to 16 values), `clamp` |
| **Expressions** of a [combine](charts/nodes/combine.md#expressions) | The inputs of a match, such as `a` or `b.mean`, and numeric attributes | The same as for a derive |

Write anything that needs a series, such as `max(series.fps)`, into the
metric of the source; the later nodes then compute with its result.

## Limits

- An expression has at most 4096 bytes, 64 levels of parentheses and
  function calls, and 256 levels of operations.
- Derived metrics can use other derived metrics up to 32 levels deep, and
  never in a circle.

## Examples

| Expression | Meaning |
|---|---|
| `bytes_transferred / load_time` | Throughput while loading (in `B/s`; show it in `Mbit/s`). |
| `derived.throughput * 8` | A derived metric times a number. |
| `frames_dropped / load_time` | Dropped frames per second of loading (`count/s`). |
| `max(series.fps)` | The peak frame rate of a sample. |
| `mean(series.fps, from=2[s])` | The mean frame rate after the first two seconds. |
| `time_to(series.loaded, 90)` | When 90 % of the model was loaded; no value if never. |
| `time_to(series.fps, 55, interp=step)` | When the frame rate first reaches 55 fps, holding each value until the next point. |
| `min(series.fps, from=derived.time_to_90)` | The lowest frame rate once 90 % is loaded. |
| `moving_avg(series.fps, 1[s])` | The frame rate, smoothed over one second. |
| `rekey(series.fps, series.loaded)` | The frame rate over the percentage loaded instead of time. |
| `clamp(load_time, 0, 10[s])` | The load time, capped at 10 s. |
| `` `load-time (cold)` - `load-time (warm)` `` | Names with special characters. |

## Next steps

- [Derived metrics](derived-metrics.md): save an expression under a name
  and use it everywhere.
- [Source](charts/nodes/source.md#metric): read an expression into a
  chart.
- The [REST API](../../../../../docs/rest/derived-metrics.md#expression-language)
  has the grammar of the language and the endpoints that check and
  evaluate expressions.
