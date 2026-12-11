---
order: 8
---

# Trends, Compare and Series

**Trends**, **Compare** and **Series** in the side menu are the
**built-in charts**. They answer the most common questions about the
results without building anything first:

| Chart | Answers | Draws |
|---|---|---|
| [Trends](trends.md) | How did a metric change from run to run, or from one SUT version to the next? | A line per case and client device, a point per run. |
| [Compare](compare.md) | How do runs, client devices or parameter values differ, and by how much against a reference? | A table with a row per compared value and run, and the differences to the reference. |
| [Series](series.md) | What does a series, such as the frame rate over time, look like across the samples of a run? | A panel per case and client device, with the median and a band per run. |

They ship with Track Record and are the same for everyone. They are built
from the same [nodes](../charts/index.md) as your own charts, but cannot
be changed or deleted. **Charts** lists them first, marked **Built-in**.

## Choose what to show

Each built-in chart has a **Variables** form above the chart. It is
empty at first: choose at least a **metric** and click **Apply**, or press
Enter in a field, to run the chart. Until then it says
`Enter a value for metric above and Apply to run the chart.` The form
works as for every chart with [variables](../charts/variables.md#choose-values-on-a-charts-page),
and the variables of each chart are listed on its page. These four come
in all of them:

| Variable | What it does |
|---|---|
| **filter** | The runs to read, as a [run filter](#pick-the-runs). Without a condition, every valid run. |
| **metric** | The [metric](../glossary.md#metric) to show, such as `load_time`, `series.fps` or a derived metric such as `derived.throughput`. It is an [expression](../expression-language.md), so `max(series.fps)` works too. |
| **unit** | The unit to show the values in, such as `ms` for a metric measured in `s`. Empty: the unit of the metric. Only units of the [unit catalogue](../metrics.md#the-unit-catalogue) are converted. |
| **include_warmup** | Also reads the samples marked as [warmup](../glossary.md#sample). Off by default. |

### Pick the runs

**filter** has the fields of the [run filter of a source](../charts/nodes/source.md#fields-of-the-run-filter).
Choose a field under **Add a condition**, give it a value, and add more:
all conditions must hold. **×** next to a condition removes it.

- **Suite**, **Client device**, **Scenario**, **Asset** and **Parameters**
  narrow the cases. **Parameters** takes `name=value`, such as
  `pipeline=meshopt`; press Enter after each.
- **Latest runs**, **Started within days** and **Since the SUT tag** follow
  new runs, so the same link shows the newest results tomorrow.
- **Validity**: invalid runs are left out unless you choose **Invalid** or
  **All** here. See [Valid and invalid runs](../runs/index.md#valid-and-invalid-runs).
- **Client device** is the name after [aliases](../aliases.md): a renamed
  device is found under its new name, with all its results.

The charts read every run that the filter finds, so a broad filter can
take a while: the chart shows its progress while the runs load.

### Share a view

The values you apply are kept in the address of the page, such as
`/trends?v.filter.suite=streaming-nightly&v.metric=load_time`. Send the
link, and the other person sees the same chart with the same values;
the newest runs, if the filter follows them. How values are written there
is in [Values in the address](../charts/variables.md#values-in-the-address).

## Rules these charts keep

The built-in charts are built so that their numbers can be trusted
without checking how they came about:

- **Samples of different runs are never mixed.** Every statistic, such as
  a mean or a percentile, is computed over the samples of one run. Runs
  meet only side by side: as points of a line, rows of a table, or
  against a reference.
- **A changed scenario is another case.** When a scenario gets a new
  [version](../suites-and-scenarios.md#versions), its results start a
  new line or row instead of continuing the old one.
- **A client device is its name.** A changed operating system or driver
  does not split a trend; [Trends](trends.md) marks where it changed.
  Aliases apply, so a renamed device continues its trend.
- **No value is shown and counted.** A [derived metric](../derived-metrics.md)
  can have [no value](../glossary.md#no-value) for a sample. Every
  statistic says how many samples it had (**n**) and how many of them had
  no value, and a difference to no value is shown as **not computable**,
  never as 0.
- **Invalid runs and warmup samples are left out** unless you ask for
  them with **Validity** and **include_warmup**.

Charts that you build yourself do not have to follow these rules, and
nothing marks one that breaks them. If you start from a copy of a
built-in chart, check them again after you change it.

## What else the page offers

- **Used by** lists the [dashboards](../dashboards.md) that place the
  chart. A dashboard can place a built-in chart and pass values to it,
  like any other chart.
- **Duplicate** opens the [chart editor](../charts/index.md) with a copy,
  to change it and save it as your own chart, for example to add a
  statistic or another visualization.
- **Export** downloads the data of the chart with the values the page
  shows: one row per point that reaches the visualization, with its
  attributes and columns, as **CSV**, **JSON (one object per line)** or
  **Parquet**.
- Below the chart, a line says how many samples a source left out and
  why, such as `Source runs left out samples: 34 without the metric`:
  runs of the filter whose cases did not measure the metric. See
  [What the chart says about missing points](../charts/visualizations.md#what-the-chart-says-about-missing-points).

## In the REST API and MCP

Scripts and AI assistants run the built-in charts by their names,
`trends`, `compare` and `series`, with the same variables, and get the
same numbers. See [Built-in charts](../../../../../../docs/rest/charts.md#built-in-charts)
in the REST API, and the MCP tool `run_chart` under
[What an assistant can do](../api-tokens.md#what-an-assistant-can-do).

## Next steps

- [Trends](trends.md), [Compare](compare.md) and [Series](series.md): each
  chart and its variables.
- [Dashboards](../dashboards.md): put a trend and a series side by side,
  with one form for both.
- [Charts](../charts/index.md): build a chart of your own when none of
  these shows what you need.
