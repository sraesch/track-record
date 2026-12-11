---
order: 23
---

# Derived metrics

A derived metric is a value that Track Record **computes** from the
uploaded results, such as a throughput from bytes and load time, or the
time until 90 % of a model is loaded. It is an
[expression](expression-language.md) with a name, and you use it like an
uploaded [metric](glossary.md#metric): in charts, in [**Trends**,
**Compare** and **Series**](built-in-charts/index.md), on the page of a case execution, and in the
REST API and MCP.

The benchmark harness uploads only **raw, measured** values. Everything
computed from them is a derived metric, for three reasons:

- **It works for old runs too.** A derived metric is computed when it is
  read, so a new one applies at once to every run ever stored.
- **It can be changed.** A derived metric has one definition. Fix or
  refine it, and every view and chart shows the new values.
- **It can have no value.** The time until a threshold that was never
  reached has no value, and that is a result, not missing data (see
  [No value and missing](#no-value-and-missing)).

![The Derived metrics page: the list of the five seeded derived metrics on the left, each with its unit and expression, and steady_fps selected on the right with its expression mean(series.fps, from=derived.time_to_90), the unit fps, the reference derived.steady_fps, its description and that it uses time_to_90](images/derived-metrics-page.png)

## The list of derived metrics

**Derived metrics** in the side menu lists them by name, each with its
unit and expression. **Search derived metrics** finds a text in the names,
expressions, units and descriptions. Click a derived metric to see it on the right, and **New**
to create one.

The derived metric you look at, the search and an open editor are kept in
the address of the page, so a link shows the same.

## A derived metric

The right side shows one derived metric:

| Part | Meaning |
|---|---|
| **Expression** | How it is computed, in the [expression language](expression-language.md). The copy button copies it. |
| **Unit** | The unit of its values. Every value is converted to it. |
| **Use it as** | How expressions and charts refer to it: `derived.<name>`. The copy button copies it. |
| **Description** | What it means, in words. |
| **Last changed** | When the definition was last saved. |
| **Uses** | The derived metrics its expression reads. Click one to go there. |
| **Used by** | The derived metrics whose expressions read this one. |

The buttons above it **Rename**, **Delete** and **Edit** it.

## Create a derived metric

1. Click **New** above the list.
2. Enter a **Name**. Expressions refer to the metric as `derived.<name>`.
3. Write the **Expression**. The editor checks it while you type and
   says what it computes (see [The check](#the-check)).
4. Choose a **Unit**, or leave it empty to keep the unit of the
   expression.
5. Optionally write a **Description**. The suggestions and the
   **Reference** of expression fields show it next to the name.
6. Try the expression on real samples under **Try it**.
7. Click **Save**. **Save** is available once the expression is valid.

![A new derived metric min_fps_loaded with the expression min(series.fps, from=derived.time_to_90): the check says the expression is valid, the result is one value per sample in fps from the uploaded series fps and loaded and the derived metric time_to_90; Try it shows the values 23.1, 19.2, 24.9 and 23.7 fps of repetitions 0 (warmup) to 3](images/derived-metrics-new.png)

**Cancel** closes the editor. If you changed something, it asks first
whether to discard it.

### Name

A name can contain any characters except a backtick (`` ` ``), and must
not start or end with a space. Short names of letters, digits and `_`,
such as `time_to_90`, are easiest to write: other names go in backticks in
expressions, as in `` derived.`time to 90` ``.

Names are unique. If a derived metric of that name exists, the editor says
so; select it in the list and use **Edit** to change it.

### The check

While you type, the server checks the expression: its syntax, that every
name exists, and that the units fit. What is wrong is underlined, and the
problems are listed below the field. The
[expression language](expression-language.md#problems-the-check-reports)
explains the common problems and the help the field gives while you
write.

Once the expression is valid, the editor says what it computes:

| Fact | Meaning |
|---|---|
| **Result** | **One value per sample**, or **A series per sample** with the dimension and unit of its x, such as `over time (s)`. |
| **Result unit** | The unit of the values: the **Unit** you chose, or the expression's own. |
| **Uploaded metrics** | The measurements it reads, also through other derived metrics. |
| **Uploaded series** | The series it reads, also through other derived metrics. |
| **Derived metrics** | The derived metrics it reads directly. |

A sample needs every uploaded metric and series in this list to get a
value; one that lacks any of them is **missing**.

### Unit

The expression has a unit of its own: `bytes_transferred / load_time` is
in `B/s`. **Unit** converts the values to another unit of the same kind,
such as `Mbit/s`, which is easier to compare with the bandwidth of a link.
The field suggests the units of the
[catalogue](metrics.md#the-unit-catalogue); below it, the editor names
the expression's own unit, which is saved if you leave **Unit** empty.

A unit the expression cannot be converted to is a problem of the
expression, for example `the expression is in "B/s", which cannot be
converted to the declared unit "s"`.

### Try it

**Try it** evaluates the expression on the samples of one case execution,
without saving it. Choose a **Run**, newest first, and a **Case
execution** of it. The values appear once the expression is valid:

- one value per sample in a table, with the warmup sample marked;
- a series per sample as a chart, one line per repetition.

A sample without a value says why: **no value**, **missing** or **error**.
Point at the word for the reason.

Run and case execution stay in the address of the page while you look at
other derived metrics, so you can try several on the same samples.

## Change a derived metric

Select it and click **Edit**. You can change the **Expression**, the
**Unit** and the **Description**; the name changes with
[Rename](#rename-a-derived-metric).

A derived metric has **no versions**: saving replaces its definition for
every analysis, past runs included. Charts, dashboards, trends and the
page of a case execution show the new values the next time they are
opened or run. The editor reminds you of this, and names the derived
metrics built on this one, which change with it.

A change that would break a derived metric built on this one is rejected.
For example, changing `time_to_90` into a series breaks `steady_fps`,
which uses it as the start of a mean:

`derived.steady_fps uses derived.time_to_90 and would no longer be valid:
from= must be a scalar, not a series`

Change the metric built on it first, or choose another name for the new
definition.

## Rename a derived metric

Click **Rename**, enter the **New name** and confirm. Before you do, the
dialog lists what the rename changes:

- The **derived metrics** that use it get their expressions rewritten to
  the new name.
- Saved **charts** and **dashboards** that use it get a new revision with
  the new name.
- Everything else that still uses the old name **stops working**:
  links to **Trends**, **Compare** or **Series** with the old name,
  expressions in charts that are not saved yet, and scripts or AI
  assistants that call the REST API or MCP with it.

## Delete a derived metric

Click **Delete** and confirm. The definition is removed for good; the
uploaded results are not affected, as a derived metric stores nothing.

A derived metric cannot be deleted while another derived metric, a saved
chart or a dashboard uses it. The dialog lists them; change or delete
them first.

## Where derived metrics show up

A derived metric can be used wherever a metric can:

- In the **Metric** of a chart [source](charts/nodes/source.md#metric), as
  `derived.<name>` or inside a longer expression, such as
  `derived.throughput * 8`.
- In **Trends**, **Compare** and **Series**, and in every chart variable of
  the type **metric**.
- In other derived metrics: `steady_fps` uses `derived.time_to_90`. A
  change to `time_to_90` changes `steady_fps` too.
- On the page of a case execution (next section).

### On a case execution

The [page of a case execution](runs/case-execution.md) has a section **Derived metrics**, which
evaluates every derived metric on its samples: those with one value per
sample in a table, one column each, and those with a series as charts.

Below, it names the derived metrics that do not apply:

- **Not applicable here (inputs missing)**: the case execution lacks a
  measurement or series that the derived metric reads.
- **Could not be evaluated**: the server could not evaluate it.

Point at a name for the reason. A single sample whose inputs do not fit
the expression, for example a series with another x unit than the
expression needs, shows **error** in its cell instead of a value. **Manage derived metrics** opens this
page.

![The Derived metrics section of a case execution of city-block.glb at 20 Mbit/s on pixel-8-lab-1: steady_fps, time_to_90 and time_to_full have no value in all four repetitions, and load_stall and throughput are not applicable here (inputs missing)](images/derived-metrics-case.png)

## No value and missing

The case execution above shows both:

- **no value**: the model never finished loading, so
  `time_to(series.loaded, 99.9)` of `time_to_full` never reaches its
  threshold. That is a result: the load did not finish. Analysis shows
  and counts it, and nothing is computed from it, so `steady_fps`, which
  starts at `derived.time_to_90`, has no value either.
- **missing**: the harness measures `load_time` only when the load
  finishes. `throughput` and `load_stall` read it, so they do not apply
  here, and analysis leaves these samples out.

An uploaded measurement always has a value; only a derived metric can
have none. Charts count it as `n_no_value` (see
[Counts and no value](charts/nodes/reduce.md#counts-and-no-value)).

## In the REST API and MCP

Derived metrics are created, changed, renamed and deleted only here, in
the web UI. With an API token of any scope, the REST API and MCP list
them, check expressions and evaluate them on a case execution (see
[Derived metrics](../../../../../docs/rest/derived-metrics.md) in the REST
API and [API tokens and MCP](api-tokens.md)).

## Next steps

- The [expression language](expression-language.md): names, functions,
  units and examples.
- [Source](charts/nodes/source.md#metric): draw a derived metric in a
  chart.
- The [glossary](glossary.md) explains [samples](glossary.md#sample),
  [metrics](glossary.md#metric) and [no value](glossary.md#no-value).
