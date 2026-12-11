---
order: 21
---

# Suites and scenarios

The benchmark harness describes what it runs with two kinds of
definitions:

- A **suite** is a set of benchmarks that runs together, such as
  `streaming-nightly`. Every run executes one suite.
- A **scenario** is one benchmark: what it does, such as opening a model
  and orbiting the camera for 40 seconds. A scenario with its inputs
  (**assets**, such as the model `city-block.glb`) and its **parameters**,
  such as a bandwidth of `20 Mbit/s`, is a **test case**.

The harness uploads these definitions with its results; nothing is created
here. **Suites & scenarios** in the side menu shows them with **all their
versions**: what each version changed, and for a scenario its test cases.
The only things you can change here are the **tags** and **annotations**
of a test case.

![The Suites & scenarios page with the tab Scenarios: the list with progressive-load (2 versions) and startup on the left; on the right progressive-load with its versions, v2 (latest) which changed camera_path and has 8 test cases and v1 with 12, and the definition of version 2, where camera_path orbit-v2 is marked with "Version 1: orbit"](images/suites-versions.png)

## Versions

A suite or scenario is a **name** with a **definition**: whatever the
harness describes it with, as JSON, such as the camera path and the
duration of a scenario. When the harness uploads a definition that differs
from every one stored under that name, it becomes a **new version**. A
definition that was uploaded before keeps its version, also if the harness
goes back to it after a change: the order of its details does not matter,
their values do.

Every result remembers the exact versions it was measured with: a run its
suite version, a case execution its scenario version. Versions never
change, and none is ever deleted.

**A new scenario version is a different case.** If a scenario changes,
its results measure something else, so analysis never mixes them with
those of the old version:

- The built-in [**Trends**, **Compare** and **Series**](built-in-charts/index.md#rules-these-charts-keep)
  keep versions apart: a trend starts over with the new version.
- Your own charts can tell them apart by `scenario.version` (see
  [Source](charts/nodes/source.md#what-a-source-produces)).

A new suite version does not split anything: the suite only says which
scenarios a run contains.

## The list

The tabs **Suites** and **Scenarios** each list their definitions by
name, with the number of versions. **Search** finds a text in the names.
Click a name to see it on the right.

The tab, the search, the selected version and test case are kept in the
address of the page, so a link shows the same. Other pages link here too:
the page of a [run](runs/run.md#overview) links its suite version, and
the page of a [case execution](runs/case-execution.md#overview) its test
case.

## A suite or scenario

The right side shows the selected suite or scenario. **Runs of this
suite** (or **Runs with this scenario**) opens the [list of runs](runs/index.md)
filtered to it.

### The versions

The table **Versions** lists them newest first:

| Column | Meaning |
|---|---|
| **Version** | Its number, from `v1`; **latest** marks the newest. Click a row to see that version. |
| **First uploaded** | When the harness uploaded this definition first. |
| **Changes** | Which details it **changed**, **added** and **removed** compared with the version before. |
| **Test cases** | Scenarios only: how many test cases this version has. |

Without a version in the address, the page shows the latest one.

### The definition of a version

**Definition of version …** shows the definition as the harness uploaded
it, one detail per row. Nested details are written with dots, such as
`camera.path`; lists are shown as they are. What differs from the version before is marked:

- a **changed** detail with the value it had, such as `Version 1: orbit`;
- an **added** detail with **New in this version**;
- a **removed** detail crossed out, with **Removed in this version**.

The copy button copies the whole definition as JSON.

## Test cases

For a scenario, **Test cases of version …** lists the test cases of the
selected version. A test case is that scenario version with a set of
assets and parameter values; the harness creates one the first time it
uploads that combination, and every later upload of it, in any run, is
the same test case.

![The test cases of version 2 of progressive-load: eight test cases, each with its parameters bandwidth and pipeline, its asset engine-block.glb 3 or city-block.glb 7, and the tag heavy on the four test cases of city-block.glb](images/suites-test-cases.png)

| Column | Meaning |
|---|---|
| **Test case** | Its number. Click a row to see its tags and annotations. |
| **Parameters** | The parameter values, with their units, such as `bandwidth=20 Mbit/s`. |
| **Assets** | The inputs, each with its version or content hash. |
| **Tags** | The tags of the test case. Click one to list only the test cases of this version that have it. |

Parameters are shown after [aliases](aliases.md). A value that was
uploaded under another name says so when you point at it: `Uploaded as
meshopt-v1`. That is why a version can list two test cases that look the
same: they were uploaded with different values, and an alias made them
one **case** for analysis (see
[What an alias changes](aliases.md#what-an-alias-changes)).

A version with many test cases shows the first 100; **Show more** adds
the next ones.

### Tags and annotations of a test case

Select a test case to see its **tags** and **annotations** below the
table. Unlike the definitions, these are yours to change:

- A **tag** is a short label, such as `heavy` or `flaky`. Type it under
  **New tag** and add it with **+**; the **×** of a tag removes it. Click a tag to
  list the test cases of this version that have it; **Show all test
  cases** removes that filter again.
- An **annotation** is a note in words, such as why a test case fails on
  one device. Write it under **New annotation** and click **Add
  annotation**. The buttons next to it change or delete it later.

![The tags and annotations of test case 13: the tag heavy, and the annotation "Large model; known to run out of memory on the Pixel at 20 Mbit/s."](images/suites-test-case.png)

Tags and annotations belong to the **test case**, not to one run: every
execution of it, in every run, shows them on its page, and charts that
show annotations list them (see
[Line](charts/nodes/line.md)). A new scenario version has new test cases,
so tags and annotations of the old version do not carry over.

## In the REST API and MCP

With an API token of any scope, the REST API and MCP list the suites,
scenarios and test cases. Tags and annotations of test cases can be
changed with a token of the scope **annotate** (see
[Definitions](../../../../../docs/rest/definitions.md),
[Tags and annotations](../../../../../docs/rest/annotations.md) and
[API tokens and MCP](api-tokens.md)). How the harness uploads suites and
scenarios is in [Ingestion](../../../../../docs/rest/ingestion.md).

## Next steps

- [Aliases](aliases.md): rename parameter values so that test cases
  continue their trends.
- [Source](charts/nodes/source.md#run-filter): read the results of a suite
  or scenario in a chart.
- The [glossary](glossary.md) explains [samples](glossary.md#sample) and
  the levels of results.
