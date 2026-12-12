---
order: 5
---

# Runs

A **run** is one execution of a benchmark suite against one version of the
system under test (the **SUT**), such as the nightly run of
`streaming-nightly` on the `main` branch. The benchmark harness uploads it
while it runs; nothing is uploaded here.

**Runs** in the side menu lists all runs, newest first, and is where Track
Record starts. Open a run to see everything it contains:

- [A run](run.md): its overview, tags, annotations, shared environment,
  attachments and case executions, and marking it invalid or deleting it.
- [A case execution](case-execution.md): one test case on one client
  device, with the measurements and series of every sample.
- [Attachments](attachments.md): the files uploaded with a run, such as
  logs and screenshots, and how to look at them.

![The Runs page: filters for suite, status, trigger, branch, client device, tags, start days and validity above the list of runs; the newest run, a manual run of streaming-nightly, is Aborted, the nightly run before it Completed with the tags baseline and nightly](images/runs-list.png)

## What a run contains

A run holds its results in levels:

```mermaid
flowchart TB
  accTitle: What a run contains
  accDescr: A run has its suite version, SUT version, shared environment, tags, annotations and attachments, and many case executions. A case execution is one test case (scenario version, assets and parameters) on one client device, with the details of the device, and has one sample per repetition. A sample holds measurements, one value per metric, and series, a list of x/y points per metric.
  run["`**Run**
  suite version
  SUT version
  shared environment
  tags, annotations
  attachments`"]
  ce["`**Case execution**
  one test case
  on one client device
  with its details`"]
  sample["`**Sample**
  warmup or not`"]
  measurement["`**Measurement**
  one value`"]
  series["`**Series**
  x/y points`"]
  run -- "many" --> ce
  ce -- "one per repetition" --> sample
  sample -- "one per metric" --> measurement
  sample -- "one per metric" --> series
```

- A **case execution** is one [test case](../glossary.md#test-case) run
  on one **client device**, such as `progressive-load` with
  `city-block.glb` at `bandwidth=20 Mbit/s` on `pixel-8-lab-1`. A run
  usually has many.
- A **[sample](../glossary.md#sample)** is one repetition of a case
  execution. The harness may mark a sample as **warmup**; analysis leaves
  warmup samples out unless you include them.
- A **measurement** is one value of a [metric](../metrics.md) in a sample,
  such as a load time; a **series** is a list of points of a metric in a
  sample, such as the frame rate over time.

Uploaded results never change, and nothing is deleted by itself: a run is
kept until someone [deletes it](run.md#delete-a-run). To correct a case
execution, the harness uploads a new one that replaces it (see
[Corrections](run.md#corrections)).

## Status

Every run has one of four statuses:

| Status | Meaning |
|---|---|
| **Running** | The harness is still uploading. The page of the run updates itself every 15 seconds. |
| **Completed** | The harness finished the run and closed it. |
| **Failed** | The harness closed the run as failed. What it uploaded before is kept. |
| **Aborted** | The harness uploaded nothing for a while (one hour unless your server is set up otherwise) and did not close the run, for example because it crashed. Track Record ended it; what was uploaded before is kept. |

The status of a finished run never changes. Failed and aborted runs count
in analysis like completed ones; to leave a run out, [mark it
invalid](run.md#mark-a-run-invalid).

## Valid and invalid runs

A run is **valid** unless someone marked it **invalid** on its page, with
a reason, for example because the lab network was throttled. An invalid
run is kept and can be opened, but analysis leaves it out: the list, the
built-in [**Trends**, **Compare** and **Series**](../built-in-charts/index.md) and the sources of your
charts show only valid runs unless you ask for invalid ones too. It can be
marked valid again at any time.

Invalid runs are marked **Invalid** in the list and drawn paler; point at
the mark to read the reason.

## The list

The list shows 50 runs at a time, newest measured start first. **Load
more** adds the next ones; the line below the list says how many are
shown.

| Column | Meaning |
|---|---|
| **Status** | The [status](#status), and **Invalid** for an [invalid run](#valid-and-invalid-runs). |
| **Started** | When the run started, as the harness measured it, in your time zone. Point at it for the exact time; click it to open the run. |
| **Duration** | From the measured start to the end; **Running** while it runs. |
| **Suite** | The suite and its version, such as `streaming-nightly v1`. |
| **SUT version** | The branch, the commit (point at it for the full hash), the release tag of the SUT if it has one, and the build configuration, such as `release`. |
| **Trigger** | What started the run: **Nightly**, **Manual** or **CI**. |
| **Tags** | The [tags](run.md#tags) of the run. Click one to filter the list by it. |

Click anywhere in a row to open the run.

Times are those the harness measured, not when it uploaded them: a run
imported today with a start last month is listed last month.

## Filter the list

The filters above the list narrow it down. Every filter you set must hold,
and the list follows each change at once.

| Filter | Shows runs … |
|---|---|
| **Suite** | of this suite. |
| **Status** | with any of the statuses you pick. |
| **Trigger** | started this way: **Nightly**, **Manual** or **CI**. |
| **Branch** | of the SUT built from this branch. |
| **Client device** | with a case execution on this client device. |
| **Tags** | with **all** these tags. Type a tag and press Enter; add as many as you like. |
| **Started from**, **Started until** | that started on or after, and on or before, these days in your time zone. Both days count. |
| **Valid**, **Invalid**, **All** | that are valid (the default), invalid, or either. |

The names to pick from are those in the stored runs. Client devices and
parameters are filtered by their names [after aliases](../aliases.md):
`pixel-8-lab-1` also finds runs uploaded as `pixel8-lab1` if an alias
renamed it.

**Clear filters** removes them all.

### More filters

**More filters** shows the more specific ones; the button counts those
that are set, and they open by themselves when a link sets one.

| Filter | Shows runs … |
|---|---|
| **Commit** | of the SUT built from this commit. |
| **SUT tag** | of the SUT with this tag, such as a release `v1.5.0`. This is the tag of the version, not a tag of the run. |
| **Build configuration** | of the SUT built this way, such as `release` or `debug`. |
| **Scenario** | with a case execution of this scenario. |
| **Asset** | with a case execution that used this asset, such as `city-block.glb`. |
| **Metric** | with a measurement or series of this metric. |
| **Parameters** | with a case execution with these parameter values. |
| **Shared environment** | in this shared environment. It is set by **Runs with this environment** on the page of a run, and **×** removes it. |

A **parameter** filter is `name=value`, such as `bandwidth=20`. Press
Enter to add it; add several for parameters that must all hold. The value
keeps its type: `bandwidth=20` finds the number 20 and `bandwidth="20"`
the text `"20"`, `progressive=true` a yes/no value. Other text is read as
text, so `pipeline=meshopt` finds `"meshopt"`.

Scenario, asset, metric, client device and parameters look at one case
execution at a time: with **Scenario** `progressive-load` and **Client
device** `pixel-8-lab-1`, a run is listed only if one of its case
executions is both. Case executions that a correction replaced do not
count.

![More filters opened, with SUT tag v1.5.0 and the parameter filter bandwidth=20 set; the button reads Fewer filters](images/runs-more-filters.png)

## Share a view

The filters are part of the address of the page, so a link shows the same
list to anyone who opens it, and the browser's back button goes back to
the filters before. Other pages link here with filters set: **Runs of this
suite** on the [Suites & scenarios](../suites-and-scenarios.md) page, or a
tag on the page of a run.

## In the REST API and MCP

With an API token of any scope, the REST API and MCP list and read runs
with the same filters (see
[Runs and results](../../../../../../docs/rest/runs.md) and
[API tokens and MCP](../api-tokens.md)). How the harness creates a run,
uploads its results and closes it is in
[Ingestion](../../../../../../docs/rest/ingestion.md).

## Next steps

- [A run](run.md): open a run and work with it.
- [Charts](../charts/index.md): analyze the results of many runs; a
  [source](../charts/nodes/source.md#run-filter) picks its runs with the
  same filters as this list.
- The [glossary](../glossary.md) explains the terms used here.
