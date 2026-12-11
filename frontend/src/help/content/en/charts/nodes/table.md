---
order: 19
---

# Table

A table shows **one row per point**, with the [columns](../../glossary.md#column) and [attributes](../../glossary.md#attribute) you
list. Use it when the numbers themselves matter: statistics per case, a
comparison with a reference, values to copy. It can **pivot** an attribute
into columns, and **mark** where a result differs from its matched
partner, for example in the version of the system under test.

![A table with the columns device.name, param.pipeline, n, n_no_value, mean in s and median in s, and a row for each of the three devices with draco and with meshopt, for example pixel-8-lab-1, draco, 10, 0, 6.1794, 5.4985](images/table-chart.png)

## Add a table

Click **Table** under **Add node**, or drag it onto the canvas, and
connect the node whose result it should show. Nothing reads it: it ends
the chart.

Every point becomes a row, so the input decides what a row is. The table
above reads `load_time`, [groups](group.md) it by device and pipeline,
[concatenates](concatenate.md) the samples of each group and
[reduces](reduce.md) them: one point per device and pipeline, with the
attributes they share and the columns of the statistics.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Columns** | yes | The columns and attributes to show, in this order. |
| **Across** | no | An attribute whose values become columns: a pivot. |
| **Mark differences to the partner in** | no | Attributes to compare with those of a matched partner. |
| **Group levels** | no | What the group levels become: tables per panel, a group column. |

A table has no axes and no units to convert: each value is shown in its
unit.

### Columns

**Columns** is a list of columns (`mean`, `n`, `a.mean`) and attributes
(`device.name`, `run.started_at`, `param.bandwidth`). Type a name and press
Enter or **+**, or pick one of the suggestions; **×** removes an entry.

- A **column** has its unit in the header. Where its values come in
  several units, each cell shows its own.
- An **attribute** shows its value, with its unit where it has one
  (`20 Mbit/s`). A point without the attribute shows **—**.
- A column without a value at a point shows **no value**, or **not
  computable** for a column that [Combine](combine.md) computes from a
  partner that is missing.
- Numbers are right-aligned and rounded to six significant digits; hover
  over one to see the full number.

### Across

**Across** turns the values of an attribute into columns. The rows are
then made by the attributes in **Columns**, and each value of **Across**
gets a column for each column in **Columns**: here the mean per device,
with a column per pipeline.

![The settings Columns with device.name and mean, and Across with param.pipeline](images/table-settings.png)

![A table with the columns device.name, draco in s and meshopt in s, and a row per device, for example macbook-m3-lab-1 with 9.15492 and 11.6717](images/table-pivot.png)

With several columns, each pivot column is named by the value and the
column, such as `draco: mean`. The values of **Across** keep the order in
which they first appear. A row without a point for a value shows **—**;
two points for the same row and value go into two rows, so that none is
hidden.

### Mark differences to the partner in

After a [Match](match.md) and a [Combine](combine.md), a point carries the
attributes of its partner under the partner's name: `b.sut.id` next to
`sut.id`. **Mark differences to the partner in** lists attributes to
compare with them. Where they differ, the cell gets a mark ⇆, and its
tooltip says what the partner has:

![A table with the columns param.pipeline, sut.id, a.mean, b.mean and difference; the sut.id 58 of each row is marked with ⇆, and the tooltip of the first mark says sut.id is 58 here and 42 in b.sut.id.](images/table-differs.png)

Here the latest run is compared with the run of release `v1.5.0`: the
system under test is another version, which may explain the difference.
The built-in chart [**Compare**](../../built-in-charts/compare.md#other-sut-versions-and-environments) marks `sut.id` and `environment.id` this
way.

The mark is on the cell of the attribute when it is one of the
**Columns**, else on the first cell of the row. An attribute without a
partner, before a combine, is a problem: **differs compares sut.id with
the same attribute of a matched partner (b.sut.id), and the input has
none: combine the inputs of a match first**.

### Group levels

- **Panels** give a table per group, each with the group's key as its
  heading.
- **Colors** add a first column **Group** with the key of the color group,
  so that rows of different groups can be told apart in one table.

## Use variables

**Columns** and **Mark differences to the partner in** take a variable of
the type list of attributes, and so does each of their entries: the
built-in **Compare** adds the attributes the viewer compares along to its
columns this way. **Across** takes a variable of the type attribute. See
[Variables](../variables.md).

## In the chart's JSON

The pivot of the picture above:

```json
{
  "id": "rows",
  "type": "table",
  "input": "stats",
  "columns": ["device.name", "mean"],
  "across": "param.pipeline"
}
```

The comparison with marks:

```json
{
  "id": "rows",
  "type": "table",
  "input": "differences",
  "columns": ["param.pipeline", "sut.id", "a.mean", "b.mean", "difference"],
  "differs": ["sut.id"]
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#visualizations)
describes the JSON of all visualizations, as the server, the REST API and MCP read it.

## Next steps

- [Match](match.md) and [Combine](combine.md) pair results with a
  reference and compute differences.
- [Single value](value.md) shows one number large.
- An export of a chart gives the data that reaches the table as a file,
  one row per point.
