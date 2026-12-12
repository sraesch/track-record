---
order: 2
---

# A case execution

A **case execution** is one [test case](../glossary.md#test-case) run on
one client device within a run: a scenario version with its assets and
parameter values, such as `progressive-load` with `city-block.glb` at
`bandwidth=20 Mbit/s` on `pixel-8-lab-1`. Click a row under **Case
executions** on the [page of a run](run.md#case-executions) to open it.

Its page shows everything that was measured, sample by sample, as the
harness uploaded it: nothing is averaged here. Its title is the scenario
and the client device, such as `progressive-load · pixel-8-lab-1`; **Back
to the run** leads to its run.

![The page of a case execution of progressive-load on pixel-8-lab-1: the Overview with its run, scenario progressive-load v2, client device, 4 samples (1 warmup), start, end and the asset city-block.glb 7; on the right the parameters bandwidth 20 Mbit/s and pipeline meshopt, the test case tag heavy and the client device details browser, gpu, model and os](images/case-execution-overview.png)

## Overview

| Detail | Meaning |
|---|---|
| **Run** | The run it belongs to, with its status. Click it to open the run. |
| **Scenario** | The scenario and its version. Click it to see this test case on the [Suites & scenarios](../suites-and-scenarios.md#test-cases) page. |
| **Client device** | The device it ran on, [after aliases](../aliases.md#what-an-alias-changes); point at a renamed one to see the uploaded name. |
| **Samples** | How many samples (repetitions) it has, and how many of them are warmup. |
| **Started**, **Ended** | The start and end the harness measured, with the duration. |
| **Assets** | The inputs, each with its version; point at one for its content hash. |
| **Uploaded** | When the harness uploaded it. |
| **Case execution ID** | Its ID; the copy button copies it. |

The page warns at the top if the run is [invalid](index.md#valid-and-invalid-runs)
or if this case execution is part of a [correction](run.md#corrections):

- **Replaced by a correction**: analysis uses the correction instead.
  **Open the correction** leads to it.
- **Correction**: this one replaces an earlier upload. **Open the replaced
  upload** leads to the old one.

## Parameters

**Parameters** lists the parameter values of the test case with their
units, after [aliases](../aliases.md). Point at a value an alias renamed
to see what was uploaded, such as `Uploaded as meshopt-v1`.

## Tags and annotations of the test case

**Test case tags** and **Test case annotations** belong to the **test
case**, not to this run: every execution of the test case, in every run,
shows the same ones. Use them for what is true of the test case itself,
such as `heavy` for a large model, or a note that it is known to run out
of memory on one device. For a note on this one run, use the
[annotations of the run](run.md#annotations).

- Type a tag under **New tag** and add it with **+** or Enter; the **×** of
  a tag removes it.
- Click a tag to find the case executions of this run whose test case has
  it.
- Write an annotation under **New annotation** and click **Add
  annotation**. The buttons next to it change or delete it.

The same tags and annotations can be changed on the
[Suites & scenarios](../suites-and-scenarios.md#tags-and-annotations-of-a-test-case)
page.

## Client device details

**Client device details** shows what the harness said about the device
when this case execution ran, such as its model, operating system and
driver, one detail per row.

A device is known by its name. When its details change, for example after
an operating system update, it stays the same device: its trends go on,
and charts can tell the details apart.

## Measurements

**Measurements** has one row per sample, in the order of the
repetitions, and one column per metric with a single value per sample,
with its unit below the name. Each cell is the value the harness uploaded.
`—` means the sample has no measurement of that metric.

![The measurements of a case execution: repetitions 0 to 3, the first marked Warmup and drawn paler, with the columns bytes_transferred in B, frames_dropped, load_complete, peak_memory in MiB and time_to_first_frame in ms](images/case-execution-measurements.png)

A sample marked **Warmup** is drawn paler: analysis leaves it out unless
you include warmup samples, for example with **Include warmup samples** in
a chart [source](../charts/nodes/source.md#include-warmup-samples). The line next
to the title counts the samples and the warmup ones among them.

## Derived metrics

**Derived metrics** computes every [derived metric](../derived-metrics.md)
on the samples of this case execution, with its current definition:
those with one value per sample in a table, those with a series as charts.
It also names the derived metrics that do not apply here, and why. See
[On a case execution](../derived-metrics.md#on-a-case-execution).

## Attachments

**Attachments** lists the files uploaded for this case execution or for
one of its samples; **Attached to** names the repetition of a sample.
What the harness stored with a file, such as when a screenshot was taken,
is under its name. See [Attachments](attachments.md).

## Series

**Series** draws each metric that was uploaded as a series in a chart of
its own, with one line per sample, such as the frame rate over the time
of each repetition.

![The series of a case execution: a chart of fps and one of loaded in % over time in s, each with a line per repetition; repetition 0 (warmup) is dashed and paler, and three pins on the lines of repetition 1 mark its screenshots at 2.5, 7.5 and 15 s](images/case-execution-series.png)

- The x axis is what the series was measured over, with its unit, such as
  `time (s)`; the y axis has the unit of the metric.
- Warmup samples are dashed and paler.
- Point at the chart to read the values of every line at that x, and the
  attachments taken near that moment.
- Click a repetition in the legend above the chart to hide or show its
  line.
- A **pin** on a line marks a file of that sample, such as a screenshot,
  at the moment the harness stored with it (see
  [Attachments on a chart](attachments.md#attachments-on-a-chart)). Point
  at it to see the picture and what was stored with it; click it to open
  the file. **Attachments** in the legend hides or shows the pins.
- A long series is drawn with up to 1,000 points; the highest and lowest
  values of every stretch are kept, so peaks and drops stay visible.

Below the charts, a table lists every series with its sample, metric,
unit, what x measures and how many points were uploaded.

## In the REST API and MCP

With an API token of any scope, the REST API and MCP read a case
execution with its samples, measurements and series, and the points of a
series (see [Runs and results](../../../../../../docs/rest/runs.md)).
Tags and annotations of test cases can be changed with a token of the
scope **annotate** (see
[Tags and annotations](../../../../../../docs/rest/annotations.md)).

## Next steps

- [Derived metrics](../derived-metrics.md): compute new values from these
  measurements and series.
- [Source](../charts/nodes/source.md): read the same results across many
  runs in a chart.
- The [glossary](../glossary.md#sample) explains samples and warmup.
