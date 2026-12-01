---
order: 90
---

# Glossary

The terms that track-record uses, in alphabetical order.

## Frame

The unit of data in a chart. A frame is an ordered list of **points**, and
all points of a frame have the same **columns**: named values with a unit,
such as `x` and `y`.

A [source](charts/nodes/source.md) gives one frame per [sample](#sample):

- A [metric](#metric) with one value per sample, such as `load_time`,
  gives a frame with **one point** and the column `y`.
- A series, such as `series.fps`, gives a frame with **one point per value
  of the series** and the columns `x` and `y`. `x` keeps the x-dimension and
  unit of the series, for example the time in milliseconds.

Every frame carries **attributes** that describe where it comes from: the
run, the version of the system under test, the case, the client device and
the sample, for example `run.id`, `device.name` or `sample.repetition`.
Later nodes filter, group, sort and match frames by these attributes, and
charts use them as axes or to color lines.

Nodes can change frames: [Group](charts/nodes/group.md) arranges them into
groups, and [Reduce](charts/nodes/reduce.md),
[Concatenate](charts/nodes/concatenate.md) and
[Combine](charts/nodes/combine.md) merge the frames of a group into one. A
merged frame keeps the attributes that all its frames share.

## Metric

A named quantity that a benchmark measures, such as `load_time` or
`bytes_transferred`. The harness uploads its values: one value per
[sample](#sample), or a whole **series** of values, such as the frame rate
over time (`series.fps`).

A metric has **one definition** that all its results share:

| Part | Meaning |
|---|---|
| **Name** | How expressions and charts refer to it, for example `load_time`. |
| **Unit** | The unit of all its values, for example `s` or `fps`. Units of the catalogue can be converted, for example from `s` to `ms`; other units are allowed but not converted. |
| **Value type** | A decimal number, a whole number or true/false. |
| **Direction** | Whether higher or lower values are better. |
| **Description** | What it measures, in words. |

- A metric is created by the first upload that sends it. Later uploads
  never change it, and one that sends another unit or value type is
  rejected.
- A metric has **no versions**. On the **Metrics** page you can change,
  rename or delete it; a change applies to all its results. Stored values
  are never rewritten: after a change of unit they are read in the new
  unit. A rename also rewrites the derived metrics that use it. A metric
  that has results or that derived metrics use cannot be deleted.
- Only **raw, measured** values are uploaded. A value computed from them,
  such as `bytes_transferred / load_time`, is a **derived metric**: an
  expression with a name, which you refer to as `derived.<name>`. An
  uploaded value is always there, but a derived metric can have **no
  value**, for example the time until a threshold that was never reached.

A [source](charts/nodes/source.md) reads a metric, a series or a derived
metric through its **metric expression**, such as `load_time`,
`max(series.fps)` or `derived.steady_fps`.

## Sample

One **repetition** of a case execution. A harness often runs the same test
case several times in a row on the same device, and each of these runs is a
sample. Each sample holds the values of the [metrics](#metric) measured in
that repetition, such as one load time and one frame rate series.

- Samples are numbered by their repetition (`sample.repetition`).
- The harness can mark a sample as **warmup**, for example a first
  repetition that fills caches. Warmup samples are stored, but analysis
  leaves them out unless you include them (`sample.warmup`).
- All samples are kept. Statistics such as the mean or a percentile are
  computed across samples, but samples of different runs are never mixed in
  the built-in charts.

The levels above a sample are: a **run** contains **case executions** (one
test case on one client device), and a case execution contains its
**samples**.
