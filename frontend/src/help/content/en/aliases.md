---
order: 25
---

# Aliases

An alias gives a value that the benchmark harness uploaded another name
in all results. Use it when a client device was renamed, when two names
mean the same device, or when a parameter value was spelled differently
in some runs. With the alias, the results of both names form one
[trend](#what-an-alias-changes), one filter value and one line in a chart.

Aliases work on two kinds of values, the **dimensions**:

- **Client device**: the name of the device a case ran on, such as
  `pixel8-lab1`.
- **Parameter**: the values of one parameter of the test cases, such as
  `meshopt-v1` of the parameter `pipeline`. Parameter values keep their
  type: the number `10` and the text `"10"` are different values.

Aliases apply everywhere at once: in the [run list](runs/index.md) and the [run details](runs/run.md), in
[**Trends**, **Compare** and **Series**](built-in-charts/index.md), in your charts and dashboards, and
in the REST API and MCP. They never change the stored results: remove an
alias, and the results show the uploaded value again.

![The Aliases page: a table with the aliases pixel8-lab1 to pixel-8-lab-1 (Client device) and meshopt-v1 to meshopt (Parameter pipeline, both Text), each in version 1, with buttons to change and remove them](images/aliases-list.png)

## The list of aliases

**Aliases** in the side menu lists the aliases, one row per value that has
an alias:

| Column | Meaning |
|---|---|
| **Dimension** | **Client device**, or **Parameter** with the parameter's name. |
| **From** | The value as uploaded. For a parameter, its type: **Text**, **Number** or **Boolean**. |
| **To** | What results show instead. |
| **Version** | How often the alias was set: every change, removal and setting again adds a version. |
| **Changed** | When the current version was set. |

Two notes can appear in a row:

- **Not in results** next to **From**: no uploaded result has this value
  yet. The alias is kept and takes effect once one is uploaded. Check the
  spelling if you expected results.
- **Results show … (chained alias)** below **To**: the value in **To** has
  an alias of its own, and results show the end of the
  [chain](#chains).

Narrow the list with **Dimension**, which shows all dimensions or one,
and **Search**, which finds a text in the values and parameter names.
Removed aliases are hidden; turn on **Show removed** to list them, so you
can set one again. The filters are kept in the address of the page, so a
link shows the same list.

## Add an alias

1. Click **Add alias**.
2. Choose the **Dimension**: **Client device** or **Parameter**. For a
   parameter, enter its **Parameter name**; the field suggests the names
   that uploads have used.
3. In **From**, enter the value as it was uploaded. The field suggests the
   uploaded values of the dimension.
4. In **To**, enter what results should show instead. Pick an existing
   value to **merge** both: the results of `pixel8-lab1` and
   `pixel-8-lab-1` then form one device. Enter a new value to
   **rename** it.
5. For a parameter, check the **Type** of both values (see
   [Types](#types-of-parameter-values)).
6. Click **Save**.

**From** and **To** must differ. Before you save, the dialog says what
saving will do:

- `Replaces the current alias to …, as a new version.` **From** already
  has an alias, and saving gives it the new target.
- `No uploaded value matches … yet.` No result has the value in **From**.
  The alias still applies to later uploads, but check the spelling.
- `… has an alias itself, so results will show ….` The value in **To**
  has an alias, so results show the end of the chain.
- `The type changes from … to ….` **From** and **To** are values of
  different types.

![The Add alias dialog for the parameter pipeline: From draco (Text), To meshopt-v1 (Text), and the note that meshopt-v1 has an alias itself, so results will show meshopt (Text)](images/aliases-add.png)

### Types of parameter values

A parameter value is a **Text**, a **Number** or a **Boolean**
(`true` or `false`), as the harness uploaded it. An alias matches only
values of its type: an alias from the number `10` does not apply to the
text `"10"`. Numbers match by their value, so `10` and `10.0` are the same
number.

The **Type** next to **From** must be the type of the uploaded value. The
**Type** of **To** follows it until you choose another one; an alias may
change the type, for example to turn the text `"20"` into the number
`20`, so that the values sort and plot as numbers.

## Change an alias

Click **Change target** (the pencil) in the row of an alias to give it
another **To**. The dimension and **From** stay; the change is a new
version, and all results show the new value at once.

## Remove an alias

Click **Remove** (the bin) in the row of an alias and confirm. Results
show the uploaded value again. The alias keeps its history: turn on
**Show removed** and click **Set again** to give it a target once more,
as a new version.

## What an alias changes

An alias changes how results are **read**, never what is stored. It
applies to all results, old and new, from the moment it is saved.

- **Names and values** are shown after aliases. Where a shown value
  differs from the uploaded one, such as the client device of a case
  execution or a parameter of a test case, its tooltip says
  `Uploaded as …`.
- **Filters** match the value after aliases. Filter by `pixel-8-lab-1`,
  and you get the results uploaded as `pixel8-lab1` too. The uploaded name
  itself no longer matches once it has an alias.
- **Test cases** with the same scenario version and assets whose
  parameters become equal after aliases form one **case** (see
  [Test cases](suites-and-scenarios.md#test-cases)): a renamed
  parameter value keeps its trend.
- **Trends** follow one case on one client device, both after aliases,
  so a renamed device continues its trends instead of starting new ones.
- **Charts** read `device.name` and `param.<name>` after aliases (see
  [Source](charts/nodes/source.md#what-a-source-produces)). Charts and
  dashboards show new values the next time they run.

Aliases are global: they apply for everyone who uses Track Record, in
every view and every interface.

## Chains

An alias may point to a value that has an alias itself, for example
`draco` → `meshopt-v1` → `meshopt`. Results show the end of the chain,
`meshopt`, and the list says so below **To**. Chains are followed up to
32 steps; a chain that leads back to a value it already passed stops
there.

Chains happen when a value is renamed twice. To keep the list easy to
read, point every old value straight at the current name.

## In the REST API and MCP

Aliases are set only here, in the web UI. The REST API lists them
([Aliases](../../../../../docs/rest/definitions.md#aliases)) with their
current version, and every endpoint and MCP tool applies them: responses
show the uploaded value and the value after aliases next to each other,
such as `name` and `resolved_name` of a client device.

## Next steps

- [Source](charts/nodes/source.md#run-filter) filters by client device and
  parameters after aliases.
- The [glossary](glossary.md) explains [samples](glossary.md#sample),
  [metrics](glossary.md#metric) and the other terms of results.
