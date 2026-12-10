---
order: 22
---

# Metrics

A metric is a quantity that your benchmarks measure, such as `load_time`
or `fps`. The benchmark harness uploads its values: one value per
[sample](glossary.md#sample), or a series of values, such as the frame
rate over time. **Metrics** in the side menu lists the uploaded metrics
with their definitions, and the [unit catalogue](#the-unit-catalogue):
the units that Track Record knows and converts.

Every metric has **one definition** that all its results share: its
unit, its value type, its direction and a description. You can change,
rename and delete it on this page. Values computed from metrics, such as
a throughput, are [derived metrics](derived-metrics.md), which have a
page of their own.

![The Metrics page with the tab Metrics: a table of the eight seeded metrics, each with its unit, value type, direction, description and when it was changed, and buttons to show its runs, edit, rename and delete it](images/metrics-list.png)

## The list of metrics

The tab **Metrics** shows one row per metric:

| Column | Meaning |
|---|---|
| **Name** | How expressions and charts refer to it: `load_time`, or `series.fps` for its series (see [Names](expression-language.md#names)). |
| **Unit** | The unit of all its values. Point at it for the unit's name and quantity. **Custom** marks a unit that contains one outside the catalogue (see [Custom units](#custom-units)). |
| **Value type** | **Decimal**, **Integer** or **Boolean**. |
| **Direction** | **Higher is better** or **Lower is better**. |
| **Description** | What it measures, in words. |
| **Changed** | When the definition was last changed. |

The buttons of a row show the **runs with this metric** (the [run list](runs/index.md#more-filters),
filtered to runs that have results for it), and **Edit**, **Rename** and
**Delete** it.

**Search metrics** finds a text in the names, descriptions and units. The
tab and the search are kept in the address of the page, so a link shows
the same list.

## Where metrics come from

Metrics cannot be created here. The harness creates a metric with the
first upload that sends results for it: every upload names the
definitions of the metrics it uses, and a name that does not exist yet
becomes a new metric with that definition.

After that, uploads **never change** the metric:

- The direction and description an upload sends are ignored.
- The unit and value type must be the ones the metric has. An upload with
  another unit or value type is rejected (`409 metric_definition_conflict`),
  because its values would be stored under the wrong unit.

So after you change a metric here, the harness has to send the new
definition. It can read the current ones from the REST API (see
[Metric definitions in uploads](../../../../../docs/rest/ingestion.md#metric-definitions-in-uploads)).

## Change a metric

Click **Edit** in the row of the metric. You can change the **Unit**, the
**Value type**, the **Direction** and the **Description**; the name
changes with [Rename](#rename-a-metric). **Save** applies the change.

A metric has **no versions**: the change applies to all its results, also
those of earlier runs. Charts, dashboards and every other view show it
the next time they are opened or run.

![The dialog Edit load_time with the unit changed from s to ms: a warning that the stored values are not converted, and a note that the new unit also applies to the derived metrics load_stall and throughput](images/metrics-edit.png)

### Unit

Changing the unit **does not convert** the stored values: they are read in
the new unit from then on. A `load_time` of `1.84` in `s` becomes `1.84 ms`.
Use it to correct a unit that was wrong from the start, for example when
the harness measured milliseconds but uploaded them as `s`. To see values
in another unit, convert them where you look at them instead (see
[Where units are converted](#where-units-are-converted)).

The field suggests the units of the catalogue; leave it empty for a
metric without a unit, such as a ratio. You can also combine them, as in
`kB/ms` (see [Combined units](#combined-units)); any other text is a
[custom unit](#custom-units).

The dialog warns before you save:

- **The stored values are not converted** appears once the metric has
  results and you change its unit or value type.
- **The new unit also applies to the derived metrics that use this
  metric** names the derived metrics whose values change with it.

A unit that would break a derived metric is rejected, and nothing is
saved. For example, giving `load_time` the unit `B` would make
`bytes_transferred / load_time` of `throughput` a plain number, which
cannot be converted to its unit `Mbit/s`. The message names each derived
metric, as in `derived.throughput uses load_time and would no longer be
valid with unit "B": ...`. Change the derived metric first.

Saved charts are not checked: a chart that converts the metric to a unit
that no longer fits shows a problem the next time it is opened or run.

### Value type

| Value type | Values |
|---|---|
| **Decimal** | Numbers with a fraction, such as `1.84`. |
| **Integer** | Whole numbers, such as a count of dropped frames. |
| **Boolean** | True or false, such as whether a model finished loading. Expressions and charts read it as `1` and `0`, so the mean of it is the share of samples where it was true. |

Like the unit, a new value type does not change the stored values.

### Direction

**Higher is better** or **Lower is better** says which way is an
improvement: a frame rate should go up, a load time down. It is shown
here and given to scripts and AI assistants through the REST API and MCP,
so they read a change the right way. Charts do not use it.

### Description

What the metric measures, in words. The suggestions and the
**Reference** of [expression fields](expression-language.md#write-an-expression-in-the-app)
show it next to the name, so write what a reader needs to choose the
right metric, for example when a value is not measured.

## Rename a metric

Click **Rename**, enter the **New name** and confirm with **Rename**. A
name must not be empty, start or end with a space, or contain a backtick
(`` ` ``); names are case-sensitive.

The results stay with the metric under its new name. Before you confirm,
the dialog lists what else the rename changes:

- The **derived metrics** that use it get their expressions rewritten to
  the new name.
- Saved **charts** and **dashboards** that use it get a new revision with
  the new name.
- The **harness** has to upload under the new name from then on. An
  upload under the old name creates a **new metric** with the old name,
  and its results are not part of the renamed one.
- Everything else that still uses the old name **stops working**: links
  to **Trends**, **Compare** or **Series** with the old name, expressions
  in charts that are not saved yet, and scripts or AI assistants that use
  it.

## Delete a metric

Click **Delete** and confirm. A metric can only be deleted when nothing
depends on it:

- **No results.** Results are only deleted together with their run, so
  a metric with results stays. Once all runs with results for it are
  deleted, the metric can go.
- **No derived metric uses it.** The dialog names them; change or delete
  them first.
- **No saved chart or dashboard uses it.** The dialog links them.

A deleted metric is removed for good. An upload that sends it creates it
again.

## The unit catalogue

Every metric and every x-dimension of a series has a unit, and a numeric
parameter can have one, such as a bandwidth in `Mbit/s`. The tab **Unit catalogue** lists the units that Track Record
knows, grouped by **quantity**: time, data size, data rate and so on.
Units of the same quantity convert into each other; units of different
quantities never do.

![The quantity Time in the unit catalogue, with the base unit s: its units from ns to d with their names and their size in seconds, and the metrics that use ms (time_to_first_frame) and s (load_time)](images/metrics-units.png)

Each quantity names its **base unit**. A table per quantity shows:

| Column | Meaning |
|---|---|
| **Symbol** | What uploads, expressions and settings write, such as `ms`. |
| **Name** | The full name, such as millisecond. |
| **In base unit** | How much one of it is in the base unit: `1 ms` is `0.001 s`. |
| **Used by** | The metrics with this unit. Click one to find it in the list of metrics. |

**Search units** finds a text in the quantities, symbols and names:
`byte`, for example, shows the units of data size and data rate that
count bytes.

The catalogue has these quantities, with the base unit first:

| Quantity | Units |
|---|---|
| Time | **`s`**, `ns`, `us` and `µs`, `ms`, `min`, `h`, `d` |
| Data size | **`B`**, `kB`, `MB`, `GB`, `TB`, `KiB`, `MiB`, `GiB`, `TiB`, `bit`, `kbit`, `Mbit`, `Gbit` |
| Data rate | **`B/s`**, `kB/s`, `MB/s`, `GB/s`, `KiB/s`, `MiB/s`, `GiB/s`, `bit/s`, `kbit/s`, `Mbit/s`, `Gbit/s` |
| Frequency | **`Hz`**, `kHz`, `MHz`, `GHz` |
| Frame rate | **`fps`** |
| Ratio | **dimensionless** (no unit), `%`, `‰`, `ppm` |
| Count | **`count`**, `thousand`, `million`, `billion` |
| Length | **`m`**, `mm`, `cm`, `km` |
| Pixels | **`px`**, `Mpx` |
| Power | **`W`**, `mW`, `kW` |
| Energy | **`J`**, `mJ`, `kJ`, `mWh`, `Wh`, `kWh` |

Some things to know:

- `kB`, `MB`, ... are powers of 1000, `KiB`, `MiB`, ... powers of 1024.
  A byte is 8 bits, so `Mbit/s` converts to `MB/s`.
- `fps` is a quantity of its own: it does not convert to `Hz`.
- A ratio has no unit: `%` is `0.01`, so `50 %` converts to `0.5`.
- `count` is not a ratio: a number of dropped frames does not convert to
  a plain number.

The catalogue comes with Track Record and grows only with new releases.

### Where units are converted

Values are stored in the unit of their metric and converted only where
you look at them:

- A [derived metric](derived-metrics.md#unit) converts its result to its
  **Unit**, such as `B/s` to `Mbit/s`.
- A chart [source](charts/nodes/source.md#unit-and-unit-of-x) converts
  the values and the x values of a series with **Unit** and **Unit of x**.
- The axes of a chart convert what they show to one unit (see
  [Units of axes](charts/visualizations.md#units-of-axes)).
- In [expressions](expression-language.md#units), `+` and `-` convert
  the second value to the unit of the first, and `*` and `/` combine
  units: `bytes_transferred / load_time` is in `B/s`.

### Combined units

A unit can be built from units of the catalogue with `*`, `/`, `^` and
parentheses, such as `kB/ms` or `1/s`. It converts like its parts:
`kB/ms` is a data rate and converts to `MB/s`, `1/s` is a frequency and
converts to `Hz`. Point at such a unit in the list of metrics to see its
quantity. Some combinations, such as `B*s`, belong to no quantity; they
still convert to the same combination of other units, such as `MB*ms`.

The tab **Unit catalogue** lists the combined units that metrics use
under **Combined units**, with their quantity.

### Custom units

A metric may have a unit that is not in the catalogue, such as
`triangles`. Track Record accepts it, but cannot convert it into the
catalogue: a custom unit converts only to itself. The list of metrics
marks it **Custom**, and the tab **Unit catalogue** lists the custom
units that metrics use first, under **Custom units**.

A unit that contains a custom unit is custom too. Expressions and charts
combine custom units like the others: `triangles / load_time` is in
`triangles/s`, which converts to `triangles/ms` but to no unit of the
catalogue. A unit that needs an offset to convert, such as `°C`, can only
be a custom unit.

## In the REST API and MCP

With an API token of any scope, the REST API and MCP list the metrics and
the unit catalogue (see
[Metrics](../../../../../docs/rest/definitions.md#metrics) and
[Units](../../../../../docs/rest/definitions.md#units) in the REST API,
and [API tokens and MCP](api-tokens.md)). Metrics are changed, renamed
and deleted only here, in the web UI: no token can do it.

## Next steps

- [Derived metrics](derived-metrics.md): compute new values from the
  metrics, such as a throughput.
- The [expression language](expression-language.md): how expressions use
  metrics, series and units.
- [Source](charts/nodes/source.md#metric): draw a metric in a chart.
