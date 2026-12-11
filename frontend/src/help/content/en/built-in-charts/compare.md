---
order: 2
---

# Compare

**Compare** puts a metric side by side **along** one dimension: runs
(the default), client devices, or the values of a case parameter, such
as two pipelines. Everything else must be the same to be compared: the
**matching key** is the case and the client device, without what is
compared. Each result is set against a **reference**, such as a release
run or one device, with its difference in the metric's unit and as a
ratio.

Use it to answer questions such as "is the new build faster than the
release?", "which device is slowest?" or "how much does meshopt gain over
draco?".


## Compare two things

1. Under **filter**, choose the runs whose results to compare: for
   example **Suite** `streaming-nightly`, **Triggered by** **Nightly**,
   **Latest runs** `2` and **Parameters** `pipeline=meshopt` and
   `bandwidth=20`.
2. Under **metric**, enter the metric, such as `load_time`.
3. Under **along**, say what to compare: keep `run.id`, or remove it with
   **×** and enter `device.name`, or a parameter such as
   `param.pipeline`, and press Enter.
4. Under **reference**, say which result the others are set against: see
   [The reference](#the-reference).
5. Click **Apply**.

## The reference

**reference** is a run filter of its own. Repeat the conditions of
**filter** in it, and add the compared value that is the reference:

| Compared along | Add to the reference |
|---|---|
| `run.id` | **Run IDs** with the ID of the reference run, such as the run of a release. |
| `device.name` | **Client device**, such as `pixel-8-lab-1`. |
| `param.pipeline` | **Parameters** `pipeline=draco`. |

For each row, the **latest** run that the reference finds is its
reference. The reference is read on its own: it need not be one of the
runs of **filter**, so a release from last month can be the reference
for last night's run.

The chart does not run without a reference: it says
`Enter a value for reference above and Apply to run the chart.` A
reference that finds more than one compared value for a row, such as
every device when you compare along `device.name`, is not averaged: the
chart fails with a message that starts with
`node "pairs": input b has two frames with the key …`. Add the compared
value to the reference to fix it.

## Read the table

Here `load_time` is compared along `device.name` for the latest two
nightly runs with meshopt at 20 Mbit/s, with `pixel-8-lab-1` as the
reference. The table has a row per compared value and run, in the order
the runs started:

![The left part of the Compare table along device.name: the columns device.name, run.id, run.started_at, a.n, a.n_no_value, a.mean and further statistics; first four rows of city-block.glb for iphone-15-lab-1 and macbook-m3-lab-1 with means of about 37 s, then six rows of engine-block.glb for the three devices with means from 8.4 to 9.1 s; the rows of the run of November 19 are marked ⇆ next to the device](images/compare-devices.png)

It is wider than the page: scroll it sideways for the differences at
its end.

![The right end of the same table: the columns a.n to a.p95, then b.mean, difference, relative and ratio; the four rows of city-block.glb show no value in b.mean and not computable in the differences, the rows of engine-block.glb have b.mean 8.788 s and differences such as 0.317 s, relative 0.0360719 and ratio 1.03607, and the reference's own row 0, 0 and 1](images/compare-differences.png) **Group** is the matching key of the row: the scenario and its
version, the assets and the parameters, and the client device unless it
is compared. The other columns are:

| Column | Meaning |
|---|---|
| The compared attribute, `run.id`, `run.started_at` | What the row is. |
| `a.n`, `a.n_no_value` | Samples of the run in this row, and those without a value. |
| `a.mean`, `a.stddev`, `a.ci_low`, `a.ci_high`, `a.median`, `a.min`, `a.max`, `a.p5` … `a.p95` | Statistics of those samples, as in [Trends](trends.md#what-a-point-shows). |
| `b.mean` | The mean of the reference for the same matching key. |
| `difference` | `a.mean − b.mean`, in the metric's unit. |
| `relative` | The difference divided by the reference: 0.05 is 5 % more. |
| `ratio` | `a.mean / b.mean`: 1 is the same as the reference. |

The reference's own row has a difference of 0 and a ratio of 1. Every
run of a row is set against the reference, not only the latest one.

A row without a reference shows **no value** in `b.mean` and **not
computable** in the differences. In the pictures, `pixel-8-lab-1` has no
load time of `city-block.glb` at 20 Mbit/s in these runs (an annotation
of the test case says it runs out of memory), so the other devices have
nothing to be compared with there.

### Other SUT versions and environments

A difference may come from the system under test or the server rather
than from what you compare. Where the run of a row has another SUT
version or another [shared environment](../runs/run.md#shared-environment)
than the reference, the row gets a mark ⇆, and its tooltip says what
differs, such as `sut.id is 56 here and 45 in b.sut.id.`:

![The Compare table along run.id for engine-block.glb on pixel-8-lab-1, against the run of November 15: the run.id of each of the latest two runs has the mark ⇆, and the tooltip of the first says sut.id is 56 here and 45 in b.sut.id.](images/compare-differs.png)

When you compare runs, that is often expected. When you compare devices
or parameters, it means a row's run had another build than the
reference's run: in the table above, the rows of the run of November 19
are marked, because the reference is the latest run, of November 20.

## Take a parameter out of the key

Normally each value of each parameter is a row of its own, so 20 and
100 Mbit/s are never compared with each other. Enter a parameter such as
`param.bandwidth` in **exclude** to leave it out of the matching key:
each cell then takes the samples of all its values from the same run,
here 6 samples instead of 3. Samples of different runs are still never
mixed. Only parameters (`param.<name>`) can be excluded.

## Variables

| Variable | Default | Meaning |
|---|---|---|
| **filter** | every valid run | The runs to compare, see [Pick the runs](index.md#pick-the-runs). |
| **metric** | required | The metric expression. |
| **unit** | the metric's | The unit of the values. |
| **include_warmup** | off | Also reads warmup samples. |
| **along** | `run.id` | What is compared: `run.id`, `device.name` or parameters such as `param.pipeline`. |
| **reference** | required | The run filter of the reference. |
| **exclude** | none | Parameters taken out of the matching key. |
| **confidence** | 0.95 | The level of `a.ci_low` and `a.ci_high`. |

## Next steps

- [Trends](trends.md): see how the difference came about, run by run.
- [Aliases](../aliases.md): merge two names of the same device or
  parameter value, so that they are compared as one.
- [Match](../charts/nodes/match.md) and [Table](../charts/nodes/table.md):
  build a comparison of your own; Compare is made of them.
