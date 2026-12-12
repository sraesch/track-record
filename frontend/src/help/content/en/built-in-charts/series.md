---
order: 3
---

# Series

**Series** shows a [series](../glossary.md#metric), a metric measured
many times per sample, such as the frame rate over the time of a load.
It draws a panel per case and client device, and in it a line per run:
the median of the run's samples at each point in time, with a band from
the 25th to the 75th percentile. Or a line per sample, to see each
repetition on its own.

Use it to look behind a single number: when the frame rate drops during
a load, how much the samples of a run differ, or whether two runs differ
only at the start.

![The Series chart of series.fps on pixel-8-lab-1 with meshopt at 20 Mbit/s for the latest three nightly runs: a panel for city-block.glb and one for engine-block.glb, each with a line per run over 40 s of time: city-block.glb rising from about 28 to 42 fps, engine-block.glb from 0 to about 60 fps within 10 s](images/series-chart.png)

## Show a series

1. Under **filter**, choose the runs: for example **Suite**
   `streaming-nightly`, **Triggered by** **Nightly**, **Latest runs** `3`
   and **Client device** `pixel-8-lab-1`.
2. Under **metric**, enter a series, such as `series.fps` or
   `series.loaded`.
3. Click **Apply**.

Each case and client device of the filter gets a panel, titled with its
scenario, assets, parameters and device; narrow the filter, for example
with **Parameters**, to get fewer panels. Each panel has a color per run,
and the legend above it names them.

The metric must be a series. A metric with a single value per sample,
such as `load_time`, cannot be drawn over time, and the chart says
`resample needs frames with an x column: the points of a series`. Use
[Trends](trends.md) for those.

## The common grid

The samples of a run measured their series at their own moments: one at
0.98 s, the next at 1.02 s. To take a median across them, the chart puts
every series onto the same points first, a **grid** from **from** to
**to** with **points** points, and computes the value of each series
there:

- **points**: how many points the grid has, ends included: 200 by
  default, from 2 to 10,000. More points show shorter drops.
- **from**, **to**: the range of x, in the unit of x (**x_unit**). Empty:
  from the smallest to the largest x of the series of the run, case and
  device. Set them to zoom into the start of a load, for example `0` to
  `10` seconds. Before the start of a series, its line has no value.
- **interp**: how a value between two measured points is found:
  `linear` (the default) draws a straight line between them; `step`
  keeps the last measured value until the next one, for values that
  jump, such as a count.

The grid is made per run, case and device. See
[Resample](../charts/nodes/resample.md) for how points outside a series
and gaps are treated.

## One line per run or per sample

**split** says what a line is:

| split | Draws |
|---|---|
| `run.id` (the default) | A line per run: the median of its samples, with the band from the 25th to the 75th percentile. A wide band means the samples of the run differ. |
| `sample.id` | A line per sample of the run, to see each repetition on its own. |

With a line per sample, the chart also marks the
[attachments](../runs/attachments.md#attachments-on-a-chart) of each
sample, such as screenshots, at the moment stored with them, and lists
them under the chart. Use `run.id` and `sample.id` together to keep the
runs apart in the legend. A median over samples belongs to no single
sample and shows none.

Warmup samples are left out of both, unless you turn on
**include_warmup**. To see every sample of a single case execution as it
was measured, without a grid, open the
[case execution](../runs/case-execution.md).

## Variables

| Variable | Default | Meaning |
|---|---|---|
| **filter** | every valid run | The runs, see [Pick the runs](index.md#pick-the-runs). |
| **metric** | required | A series, such as `series.fps`. |
| **unit** | the metric's | The unit of y. |
| **x_unit** | the series' | The unit of x, such as `ms` for a series over `s`. **from** and **to** are in this unit. |
| **include_warmup** | off | Also reads warmup samples. |
| **points** | 200 | Points of the grid. |
| **from**, **to** | the range of the series | The range of the grid. |
| **interp** | `linear` | `linear` or `step`. |
| **split** | `run.id` | `run.id` for a line per run, `sample.id` for a line per sample. |

## Next steps

- [Trends](trends.md): follow a value computed from a series, such as
  `max(series.fps)` or a [derived metric](../derived-metrics.md), from run
  to run.
- [Resample](../charts/nodes/resample.md) and
  [Combine](../charts/nodes/combine.md): build a series chart of your
  own; Series is made of them.
