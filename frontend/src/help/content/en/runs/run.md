---
order: 1
---

# A run

Click a run in the [list](index.md#the-list) to open its page. It shows
what the run is, what you noted about it, the files uploaded with it and
its case executions. Its title is the suite and the start, such as
`streaming-nightly · Nov 20, 2026, 2:05 AM`; **All runs** leads back to the
list.

![The page of a nightly run of streaming-nightly: the Overview with status Completed, trigger Nightly, start and end, suite streaming-nightly v1, 24 case executions, commit, branch main and build configuration release; on the right the tags baseline and nightly, the annotations and the shared environment with backend hub 2.4.0, cache cold, region eu-central and server stream-server-01](images/run-overview.png)

The address of the page contains the run ID, such as
`/runs/8aae2940-cd06-5c8e-850b-fb0ee931651a`, so you can send it to
someone. The filters of the case executions and an open attachment are in
the address too.

## Overview

| Detail | Meaning |
|---|---|
| **Status** | The [status](index.md#status) of the run, and **Invalid** if it was [marked invalid](#mark-a-run-invalid). |
| **Trigger** | What started it: **Nightly**, **Manual** or **CI**. |
| **Started**, **Ended** | The start and end the harness measured, with the duration. Point at a time for the exact one with seconds and time zone. |
| **Suite** | The suite and its version. Click it to see that version on the [Suites & scenarios](../suites-and-scenarios.md) page. |
| **Case executions** | How many [case executions](#case-executions) the run has, without those a correction replaced. |
| **Commit** | The commit of the SUT; point at it for the full hash, and copy it with the button next to it. |
| **Branch**, **Release tag**, **Build configuration** | The rest of the SUT version, if the harness sent it. The release tag is the tag of the SUT, such as `v1.5.0`. |
| **Last upload** | When the harness last uploaded something for this run, by the server's clock. A running run without uploads for an hour (unless your server is set up otherwise) is [aborted](index.md#status). |
| **First upload** | When the harness created the run on the server. |
| **Run ID** | The ID the harness gave the run. The copy button copies it. |

## Tags

A **tag** is a short label on a run, such as `nightly`, `baseline` or
`experiment`. The harness can upload tags with the run, and you can add
and remove them here:

- Type a tag under **New tag** and add it with **+** or Enter.
- The **×** of a tag removes it.
- Click a tag to list all runs with it.

Tags help you find runs again, in the list (filter **Tags**) and in charts:
a chart [source](../charts/nodes/source.md#run-filter) can pick runs by
tag, such as all runs since the one tagged `baseline`.

## Annotations

An **annotation** is a note in words on the run, such as why it failed.
Write it under **New annotation** and click **Add annotation**. The
buttons next to an annotation change or delete it; a changed one is
marked **edited**. Annotations have no author: everyone who uses Track
Record sees and can change them.

## Shared environment

**Shared environment** shows what the harness said about the environment
that all case executions of the run shared, such as the server, its
software version and the region, one detail per row. Nested details are
written with dots.

Runs with exactly the same details share one environment. **Runs with
this environment** lists them; a changed detail, such as a new backend
version, is a new environment.

## Case executions

**Case executions** lists what the run executed: each row is one
[test case](../glossary.md#test-case) on one client device. Click a row to
open the [case execution](case-execution.md).

![The case executions of a nightly run with the search "city-block draco iphone" and Show superseded on: 3 of 25 match, all progressive-load v2 with city-block.glb 7 on iphone-15-lab-1; the one at 100 Mbit/s is there twice, once paler and marked Superseded, once marked Correction](images/run-case-executions.png)

| Column | Meaning |
|---|---|
| **Scenario** | The scenario and its version, such as `progressive-load v2`. Marked **Superseded** or **Correction** for [corrections](#corrections). |
| **Parameters** | The parameter values with their units, such as `bandwidth=20 Mbit/s`. |
| **Assets** | The inputs, each with its version; point at one for its content hash. |
| **Client device** | The device it ran on. |
| **Samples** | How many samples (repetitions) it has, warmup included. |
| **Duration** | From its measured start to its end. |

Parameter values and client devices are shown [after
aliases](../aliases.md#what-an-alias-changes): point at a value that an
alias renamed to see what was uploaded, such as `Uploaded as meshopt-v1`.

The list shows the first 100 that match; **Show more** adds the next
ones. While the run is running, new case executions appear by themselves.

### Filter the case executions

| Filter | Shows case executions … |
|---|---|
| **Scenario** | of this scenario. |
| **Client device** | on this client device. |
| **Search** | that contain all the words you type anywhere: in the scenario, a parameter (`bandwidth=20`), an asset, a tag of the test case or the client device. |
| **Show superseded** | also those that a correction replaced. |

The line next to the title says how many match. **Clear filters** removes
the filters; **Show superseded** stays as it is.

### Corrections

Uploaded results never change. If a case execution was measured wrongly,
the harness can upload it again as a **correction** (see
[Corrections](../../../../../../docs/rest/ingestion.md#corrections)): a new case execution
of the same test case on the same device in the same run, which
**supersedes** the old one.

- The correction is marked **Correction** and is used in analysis.
- The old one is kept but hidden. Switch on **Show superseded** to see it,
  marked **Superseded**; analysis and the filters of the run list leave it
  out.

The pages of both link to each other.

## Attachments

**Attachments** lists the files uploaded with the run, such as logs,
screenshots and reports, whether they belong to the run, one of its case
executions or one sample. See [Attachments](attachments.md).

## Mark a run invalid

If a run's results are not representative, for example because the lab
network was throttled, mark it invalid: analysis then leaves it out (see
[Valid and invalid runs](index.md#valid-and-invalid-runs)). Nothing is
deleted.

1. Click **Mark invalid** at the top of the page.
2. Write the **Reason**, such as `Lab network was throttled by a firewall
   update`. A reason is required.
3. Click **Mark invalid** in the dialog.

![The dialog "Mark this run invalid?" with the reason "Lab network was throttled by a firewall update; results are not representative."](images/run-invalidate.png)

An invalid run shows a notice with the reason at the top of its page, and
its case executions show it too. **Mark valid** in the notice makes it
valid again, and analysis uses it again.

## Delete a run

**Delete** removes the run for good: with all its case executions,
samples, series and attachments. This cannot be undone; only a backup of
the server can bring it back. Usually [marking it
invalid](#mark-a-run-invalid) is enough: it keeps the results, but
analysis leaves them out.

1. Click **Delete** at the top of the page.
2. Type the **Run ID** shown in the dialog, to confirm that you mean this
   run. The ID is under [Overview](#overview) too, with a copy button.
3. Click **Delete permanently**.

![The dialog "Delete this run permanently?", which asks to type the run ID to confirm, with the ID typed in and the button Delete permanently](images/run-delete.png)

The list of runs opens afterwards. Deleting is the only way results ever
leave Track Record: nothing is deleted by itself.

## In the REST API and MCP

With an API token of any scope, the REST API and MCP read a run, its case
executions and attachments (see
[Runs and results](../../../../../../docs/rest/runs.md)). Tags and
annotations can be changed with a token of the scope **annotate** (see
[Tags and annotations](../../../../../../docs/rest/annotations.md)).
Marking a run invalid or valid and deleting it need a token of the scope
**delete**; deleting takes the run ID as confirmation there too (see
[Invalidating and deleting runs](../../../../../../docs/rest/lifecycle.md)
and [API tokens and MCP](../api-tokens.md)).

## Next steps

- [A case execution](case-execution.md): the measurements and series of
  one test case on one device.
- [Attachments](attachments.md): look at the files of a run.
- [Charts](../charts/index.md): compare this run with others.
