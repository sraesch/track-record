---
order: 1
---

# Getting started

Track Record keeps the results of your benchmarks: every run, with each
measured value and series, for as long as you like. It helps you
analyze them: follow a metric from run to run, compare runs, devices and
parameters, and build charts and dashboards of your own.

This page takes you once around the app. Each step links to the page
that explains it in full.

## How results get here

Track Record does not run benchmarks. Your **benchmark harness** runs
them and uploads the results while it runs, through the REST API: it
creates a [run](glossary.md#run), adds the results of each test case and
client device as they finish, and closes the run at the end. If the
harness crashes, what it uploaded so far is kept.

```mermaid
flowchart LR
  accTitle: How results get into Track Record and out again
  accDescr: The benchmark harness uploads results through the REST API with a Write token. Track Record keeps them. You look at them in the web UI; scripts read them through the REST API with a Read token, and AI assistants through MCP.
  harness["`**Benchmark harness**
  runs the benchmarks`"]
  tr["`**Track Record**
  keeps every result`"]
  ui["`**You**
  in the web UI`"]
  scripts["`**Scripts**
  REST API`"]
  ai["`**AI assistants**
  MCP`"]
  harness -- "uploads (Write token)" --> tr
  tr --> ui
  tr -- "Read token" --> scripts
  tr -- "Read token" --> ai
```

Uploaded results never change, and nothing is deleted by itself. A run
that went wrong can be [marked invalid](runs/run.md#mark-a-run-invalid):
it stays, but analysis leaves it out.

### Connect the benchmark harness

If **Runs** says `No runs yet.`, the harness has not uploaded anything
yet. To connect it:

1. Open **API tokens** in the side menu and click **Create token**.
   Give it a name, such as `nightly harness`, and the scope **Write**.
2. Copy the secret. It is shown only once; see
   [Create a token](api-tokens.md#create-a-token).
3. Give the harness the secret and the **machine address** of your
   installation, which is not the address of the web UI. Whoever runs
   Track Record knows it; see [Connect a client](api-tokens.md#connect-a-client).
4. The harness uploads as [Ingestion](../../../../../docs/rest/ingestion.md)
   describes. Its runs appear under **Runs** as soon as it creates them.

## Find your way around

![Track Record with the side menu open: Analysis with Runs, Dashboards, Charts, Compare, Trends and Series, Definitions with Suites & scenarios, Metrics, Derived metrics and Aliases, Administration with API tokens; the list of runs on the right, and Help, About and Color mode at the top right](images/getting-started-app.png)

The **side menu** on the left has three parts:

| Part | Pages | For |
|---|---|---|
| **Analysis** | [Runs](runs/index.md), [Dashboards](dashboards.md), [Charts](charts/saved-charts.md), and the built-in charts [Compare, Trends and Series](built-in-charts/index.md) | Looking at the results. |
| **Definitions** | [Suites & scenarios](suites-and-scenarios.md), [Metrics](metrics.md), [Derived metrics](derived-metrics.md), [Aliases](aliases.md) | What the results mean: what was run, what was measured, values computed from them and names to merge. |
| **Administration** | [API tokens](api-tokens.md) | Letting the harness, scripts and AI assistants connect. |

The button at the top left folds the side menu into a narrow bar of
icons. At the top right are **Help** (this help), **About** (what changed
in each version of Track Record) and **Color mode** (**System**,
**Light** or **Dark**).

Everything a page shows is in its address: the filters of the run list,
the values of a chart, the section of a help page. Copy the address to
send someone exactly what you see, or bookmark it. The browser's Back
goes to what you saw before.

Most pages have a **?** at the top that opens their help. Next to a
setting, the **?** opens the help about that setting.

## Look at the results

1. **Runs** lists every run, newest first. Filter it by suite, status,
   branch, client device, tags or days; see [Runs](runs/index.md).
2. Click a run to open it: its SUT version, tags, annotations, files and
   its **case executions**, one per test case and client device; see
   [A run](runs/run.md).
3. Click a case execution to see the value of each metric in each
   sample, and charts of its series, such as the frame rate over time;
   see [A case execution](runs/case-execution.md).

Tags and annotations on a run say what was special about it, for
example `baseline` or "new decoder merged". They show in the run list
and on the trends of the metrics.

## Follow a metric and compare

The built-in charts in the side menu answer the most common questions
without building anything:

- **Trends**: how a metric changed from run to run, one line per case
  and client device, with changes of the SUT version and annotations
  marked.
- **Compare**: how runs, client devices or parameter values differ, and
  by how much against a reference.
- **Series**: what a series, such as the frame rate while loading, looks
  like across the samples of a run.

Open one, choose the runs under **filter** and a **metric**, such as
`load_time`, and click **Apply**:

![A trend of load_time on one client device over the nightly runs, with a band for its confidence interval, dashed marks where the SUT version changed and dotted annotations](built-in-charts/images/trends-chart.png)

[Trends, Compare and Series](built-in-charts/index.md) explains how to
pick runs and the rules these charts keep, such as never mixing two
versions of a scenario in one line.

## Build your own charts

When the built-in charts do not show what you need, build a chart of
your own:

1. Open **Charts** and click **New chart**.
2. Add a source that reads a metric, arrange and merge its results with
   other nodes, and draw them with a visualization.
3. Give the chart a title and save it.

[Build a chart](charts/editor.md#build-a-chart) goes through it step by
step; [Charts](charts/index.md) lists every node. Saved charts are shared
with everyone and keep their [history](charts/saved-charts.md#history).

A [dashboard](dashboards.md) puts several charts side by side and gives
them values from one form, for example the device and the runs to show.

## Shape what the results mean

These pages change how all results are read, in the web UI, the REST API
and for AI assistants alike:

- [Metrics](metrics.md): the unit and direction of each metric. Values
  in a unit of the catalogue can be shown in another, such as `ms`
  instead of `s`.
- [Derived metrics](derived-metrics.md): values computed from the
  measured ones, such as a throughput, also for runs uploaded long ago.
- [Aliases](aliases.md): merge a client device or parameter value that
  was uploaded under two names.
- [Suites and scenarios](suites-and-scenarios.md): what the harness ran,
  and what changed from one version to the next.

## Ask an AI assistant

An AI assistant such as Claude can read the results through MCP: list
runs, run the built-in and saved charts, and with the right token tag
runs or save charts. See [API tokens and MCP](api-tokens.md#connect-an-ai-assistant-through-mcp).

## Words to know

| Word | Meaning |
|---|---|
| [Run](glossary.md#run) | One execution of a benchmark suite against one version of the system under test. |
| [Case execution](glossary.md#case-execution) | One test case on one client device, within a run. |
| [Sample](glossary.md#sample) | One repetition of a case execution, with a value per metric. |
| [Metric](glossary.md#metric) | What is measured, such as `load_time` or the series `fps`. |
| [Frame](glossary.md#frame) | What flows through a chart: a list of points, at first those of one sample. |

The [glossary](glossary.md) explains every term; the
[start page of the help](index.md) lists all topics, and the search above
finds any word in them. When something does not look right,
[Troubleshooting](troubleshooting.md) lists the usual causes.
