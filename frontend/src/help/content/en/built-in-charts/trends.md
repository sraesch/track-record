---
order: 1
---

# Trends

**Trends** follows a metric from run to run: one line per case and client
device, with one point per run, in the order the runs started. Each point
is the mean of the run's samples, with a band for its confidence
interval. Dashed lines mark where the SUT version, the shared environment
or the details of the device changed, and the annotations of the runs are
shown with them.

Use it to see whether a change made something slower or faster, and since
when.

![The Trends chart of load_time for engine-block.glb with meshopt at 20 Mbit/s on pixel-8-lab-1 over all nightly runs: a line at about 9 s from October 22 to November 14 and a second one from November 15, for the new scenario version; with the band of its confidence interval; dashed marks such as sut.id changed and sut.id, device.details changed, dotted annotations such as "meshopt decoder 0.21 merged", and the list of annotations below](images/trends-chart.png)

## Show a trend

1. Under **filter**, choose the runs: for example **Suite**
   `streaming-nightly`, **Triggered by** **Nightly** and **Client device**
   `pixel-8-lab-1`.
2. Under **metric**, enter the metric, such as `load_time`.
3. Click **Apply**.

Every case and client device that the filter finds gets a line of its
own, so narrow the filter to the cases you want to follow: with
**Asset** `engine-block.glb` and **Parameters** `pipeline=meshopt` and
`bandwidth=20`, the picture above shows one case. It still has two lines,
because the scenario got a new version on November 15: results of
another [scenario version](../suites-and-scenarios.md#versions) never
continue the old line.

Hold the pointer over a point to see its run and value, such as
`8.84767 s (n = 3, no value: 0)`: the mean of 3 samples, none of them
without a value. See [Line chart](../charts/nodes/line.md#what-a-line-chart-draws)
for how lines, gaps and the legend are drawn.

## What a point shows

A point is computed over the samples of **one** run, never over several
runs. By default the line is the mean (`a.mean`) and the band its
confidence interval (`a.ci_low` to `a.ci_high`) at the level of
**confidence**, 0.95 unless you change it. **y**, **low** and **high**
choose other statistics of the run:

| Column | Meaning |
|---|---|
| `a.mean`, `a.median` | Mean and median of the samples. |
| `a.min`, `a.max` | Smallest and largest value. |
| `a.p5`, `a.p25`, `a.p75`, `a.p95` | Percentiles. |
| `a.stddev` | Standard deviation. |
| `a.ci_low`, `a.ci_high` | Bounds of the confidence interval of the mean. |
| `a.n`, `a.n_no_value` | Samples, and those among them without a value. |

For the median with the middle half of the samples as the band, set
**y** to `a.median`, **low** to `a.p25` and **high** to `a.p75`; set the three together, so that the band fits the
line. The statistics are those of [Reduce](../charts/nodes/reduce.md#functions).

## Marks and annotations

The trend marks three kinds of change with a dashed vertical line,
labelled with what changed:

| Mark | Means |
|---|---|
| `sut.id changed` | Another version of the system under test: another commit, branch, tag or build configuration. |
| `environment.id changed` | Another [shared environment](../runs/run.md#shared-environment), such as an upgraded server. |
| `device.details changed` | The same device with other details, such as an operating system update. The line goes on. |

The annotations of the runs, the test cases and the time the trend
covers are drawn as dotted lines and listed under **Annotations** below
the chart. A jump next to a mark or an annotation usually has its
explanation there. Add annotations on the page of a [run](../runs/run.md#annotations)
or a [test case](../suites-and-scenarios.md#tags-and-annotations-of-a-test-case).

## Over SUT versions

By default, x is the start of the run (`run.started_at`). Set **x** to
`sut.commit` to follow the metric over versions of the system under test
instead: each commit is a category on the x axis, in the order of its
first run, and the points stay in the order the runs started. Another
attribute of the SUT version works too.

## Relative to a reference run

To see how much faster or slower each run was than one run you trust,
such as a release:

1. Open that run and copy its **Run ID** from its
   [overview](../runs/run.md#overview).
2. Paste it into **reference_run** and press Enter.
3. Set **y** to `relative`, **low** to `relative_low` and **high** to
   `relative_high`, and click **Apply**.

Each point is then divided by the mean of the reference run for the same
case and client device: 1 is as fast as the reference, 1.1 is 10 % more
(slower, for a time). These values have no unit.

![The same trend relative to the run of release v1.4.0 on October 22: a line between 0.96 and 1.07 until November 14, with its band, no line after it, and the note "6 points have no value: the lines have gaps there."](images/trends-relative.png)

- The reference must be one of the runs that **filter** finds.
- A line whose case the reference run did not measure, here the new
  scenario version, has no reference: its points have no value, and the
  chart says so below.
- Without a reference run, `relative` has no value everywhere.

## Variables

| Variable | Default | Meaning |
|---|---|---|
| **filter** | every valid run | The runs, see [Pick the runs](index.md#pick-the-runs). |
| **metric** | required | The metric expression. |
| **unit** | the metric's | The unit of the values. |
| **include_warmup** | off | Also reads warmup samples. |
| **x** | `run.started_at` | What the x axis shows; `sut.commit` for a trend over SUT versions. |
| **reference_run** | none | The ID of the reference run, for `relative`. |
| **confidence** | 0.95 | The level of `a.ci_low` and `a.ci_high`. |
| **y**, **low**, **high** | `a.mean`, `a.ci_low`, `a.ci_high` | The line and its band. |

## Next steps

- [Compare](compare.md): put the latest runs side by side with the
  differences to a reference.
- [Series](series.md): look into the series behind a point, such as the
  frame rate over time.
- [Line chart](../charts/nodes/line.md): build a trend of your own; the
  page shows Trends as an example.
