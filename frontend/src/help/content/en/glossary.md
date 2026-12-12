---
order: 90
---

# Glossary

The terms that track-record uses, in alphabetical order. How the REST
API names the stored results (runs, case executions, samples, series) is
in its [Concepts](../../../../../docs/rest/concepts.md).

## Alias

Another name for an uploaded client device name or parameter value, which
all results show instead, for example after a device was renamed. Results
of both names then form one device or one value. See
[Aliases](aliases.md).

## Attachment

A file that the harness uploaded with a [run](#run), such as a log or a
screenshot, belonging to the run, a [case execution](#case-execution) or
a [sample](#sample). See [Attachments](runs/attachments.md).

## Attribute

A named value that says where a [frame](#frame) or a point comes from,
such as `run.id`, `device.name`, `param.bandwidth` or `sample.repetition`.
A [source](charts/nodes/source.md#what-a-source-produces) sets them, and a
[Derive](charts/nodes/derive.md) adds new ones as `attr.<name>`. Nodes
filter, group, sort and match frames by their attributes.

## Case execution

One [test case](#test-case) executed on one client device within a
[run](#run), with its [samples](#sample). A harness can replace one with a
**correction**; the replaced one is kept but left out of analysis. See
[A case execution](runs/case-execution.md).

## Column

A named value with a unit that every point of a [frame](#frame) has,
such as `x`, `y` or `mean`. A source gives `y` (and `x` for a series);
[Reduce](charts/nodes/reduce.md) and [Combine](charts/nodes/combine.md)
compute new columns.

## Derived metric

A value computed from the uploaded results of a sample, such as
`bytes_transferred / load_time`: an [expression](#expression) with a name,
which you refer to as `derived.<name>`. It is computed when it is read, so
it applies to every stored run, and it can have [no value](#no-value). See
[Derived metrics](derived-metrics.md).

## Expression

A formula that computes a value from the measurements and series of one
[sample](#sample), such as `max(series.fps)`. [Derived metrics](#derived-metric)
and the metric of a [source](charts/nodes/source.md) are expressions. See
[Expression language](expression-language.md).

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

## Group

A list of [frames](#frame) that belong together, with a **key**: the
[attributes](#attribute) it was formed by and their values, such as
`param.pipeline: draco`. [Group](charts/nodes/group.md) makes groups. See
[Groups and levels](charts/groups-and-levels.md#groups-and-keys).

## Level

One layer of nested [groups](#group). Each Group and each Match node adds one;
[Flatten](charts/nodes/flatten.md) and the merging nodes take the innermost
one away. The **innermost groups** hold frames rather than groups, and the
nodes that work per group act on them. A visualization shows levels as
[panels](#panel) and colors. See
[Groups and levels](charts/groups-and-levels.md#levels).

## Metric

A named quantity that a benchmark measures, such as `load_time` or
`bytes_transferred`. The harness uploads its values: one value per
[sample](#sample), or a whole **series** of values, such as the frame rate
over time (`series.fps`).

A metric has **one definition** that all its results share:

| Part | Meaning |
|---|---|
| **Name** | How expressions and charts refer to it, for example `load_time`. |
| **Unit** | The unit of all its values, for example `s` or `fps`. Units of the [catalogue](metrics.md#the-unit-catalogue), and units made of them such as `kB/ms`, can be converted, for example from `s` to `ms`; other units are allowed but not converted. |
| **Value type** | A decimal number, a whole number or true/false. |
| **Direction** | Whether higher or lower values are better. |
| **Description** | What it measures, in words. |

- A metric is created by the first upload that sends it. Later uploads
  never change it, and one that sends another unit or value type is
  rejected.
- A metric has **no versions**. On the [Metrics](metrics.md) page you
  can change, rename or delete it; a change applies to all its results. Stored values
  are never rewritten: after a change of unit they are read in the new
  unit. A rename also rewrites the derived metrics that use it. A metric
  that has results or that derived metrics use cannot be deleted.
- Only **raw, measured** values are uploaded. A value computed from them,
  such as `bytes_transferred / load_time`, is a **derived metric**: an
  expression with a name, which you refer to as `derived.<name>`, written
  in the [expression language](expression-language.md) (see
  [Derived metrics](derived-metrics.md)). An
  uploaded value is always there, but a derived metric can have **no
  value**, for example the time until a threshold that was never reached.

A [source](charts/nodes/source.md) reads a metric, a series or a derived
metric through its **metric expression**, such as `load_time`,
`max(series.fps)` or `derived.steady_fps`.

## No value

A value that does not exist, as opposed to one that is missing: for
example a [derived metric](#metric) whose threshold was never reached, or a
difference to a partner that a [match](#partner) did not find. It is shown
and counted (`n_no_value`), but never computed with. See
[No value, missing and errors](expression-language.md#no-value-missing-and-errors)
and [Counts and no value](charts/nodes/reduce.md#counts-and-no-value).

## Node

A step of a chart: a [source](charts/nodes/source.md) that reads results,
a node that arranges or merges [frames](#frame), or the
[visualization](#visualization) at the end. A chart is a graph of nodes,
built in the [chart editor](charts/editor.md). See
[Charts](charts/index.md#nodes).

## Panel

One small chart per [group](#group) of a [level](#level). All panels of a
chart share their axis ranges, so they can be compared at a glance. See
[Groups become panels and colors](charts/visualizations.md#groups-become-panels-and-colors).

## Partner

A frame of another input of a [Match](charts/nodes/match.md) that has the
same **key** as a frame of input `a`: the [attributes](#attribute) chosen
under [Key](charts/nodes/match.md#key) are equal. Frames without a partner
are dropped unless the match keeps them.

## Revision

One saved state of a chart or dashboard. Every save adds a revision;
revisions never change, and restoring an old one saves it again as the
newest. See [History](charts/saved-charts.md#history).

## Run

One execution of a benchmark [suite](#suite) against one version of the
system under test (SUT), with its status, tags and [case
executions](#case-execution). A run can be marked **invalid**, which keeps
it but leaves it out of analysis. See [Runs](runs/index.md).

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
  the [built-in charts](built-in-charts/index.md#rules-these-charts-keep).

The levels above a sample are: a [run](#run) contains [case
executions](#case-execution) (one [test case](#test-case) on one client
device), and a case execution contains its **samples**.

## Scenario

One benchmark, such as opening a model and orbiting the camera. The
harness uploads its definition; a changed definition is a new **version**,
and the results of different versions are never mixed in the built-in
charts. See [Suites and scenarios](suites-and-scenarios.md).

## Suite

A set of [scenarios](#scenario) that runs together, such as a nightly
suite. Every run executes one version of a suite. See
[Suites and scenarios](suites-and-scenarios.md).

## Test case

A [scenario](#scenario) version with its assets and parameter values, such
as `progressive-load` v2 with `city-block.glb` at `bandwidth=20 Mbit/s`.
A case execution runs one test case on one client device. Test cases have
tags and annotations, which every execution of them shows. See
[Test cases](suites-and-scenarios.md#test-cases).

## Variable

A named value that stands in for a node setting; the chart gets its value
when it runs, for example from the address of its page or from a
dashboard. A variable without a default is **optional**: when it has no
value, the settings it stands for are left out. See
[Variables](charts/variables.md).

## Visualization

The last node of a chart, which draws its result: a line chart, scatter
plot, bar chart, box plot, heatmap, single value or table. Its **roles**
name the column or attribute to draw on each axis. See
[Visualizations](charts/visualizations.md).
