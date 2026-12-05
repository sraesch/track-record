---
order: 7
---

# Select latest

Select latest keeps what belongs to the **latest runs**: in each group, the
[frames](../../glossary.md#frame) of the latest N runs, or, in each frame,
the points of the latest N runs. Everything else is dropped. "Latest"
means the measured start of the run, as the harness reported it, and the
run id where two runs started at the same time; it is the order of the run
list.

A source can already read only the latest runs (**Latest runs** in its
[run filter](source.md#run-filter)). The difference is **where** the runs
are counted. The run filter counts runs once, for the whole source. Select
latest counts them **in every group** on its own, after a
[group](group.md). So "the latest run of each case" keeps, for a case that
was not measured in the newest run, its latest run before that, where the
run filter would drop the case.

![The chart editor with the chain source "loads", group "cases" by case, select latest "latest" and a table, and the form of the select latest on the right with an empty Runs field and Target Default (Frames)](images/select-latest-editor.png)

## Add a select latest

Select the node whose result you want to cut down, usually a
[group](group.md), then click **Select latest** under **Add node** in the
list on the left. The new node reads the selected node. A new select
latest keeps the frames of the latest run of each group.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Input** | yes | The node whose result it reads. |
| **Runs** | no | How many of the latest runs to keep. Empty: 1. |
| **Target** | no | **Frames** (the default) or **Points**: what to keep or drop. |

On the canvas, both settings are in the section **Scope**.

![The settings Runs with 3 and Target with Default (Frames)](images/select-latest-settings.png)

### Runs

A whole number of at least 1; empty means 1. With 3, each group keeps the
frames of its 3 latest runs: all their frames, for example all repetitions
of a case in each of these runs.

A group with fewer runs keeps all of them. Runs are counted among the
frames of the group, so a run without a frame in a group does not count
there.

![The Runs field with 0, outlined in red, and the problem "Enter a whole number of at least 1."](images/select-latest-problem.png)

### Target

- **Frames** (the default) looks at the run of each frame (`run.id` and
  `run.started_at`) and keeps the frames of the latest runs in each
  innermost group, or in the whole list where there are no groups.
- **Points** looks at the run of each point and keeps, in each frame, the
  points of the latest runs. Points have runs of their own after a
  [reduce](reduce.md) or [concatenate](concatenate.md) that merged frames
  of several runs. A point without a run of its own takes the run of its
  frame.

Frames, or points, **without a run** are dropped. This happens after a
merge across runs: a [reduce](reduce.md) of a group that holds several
runs gives a frame without `run.id`, because the runs differ. Select
latest on **Frames** would drop every frame, so the editor reports a
problem on **Target**, for example "after stats, which merges frames of
different runs, the frames have no run.id, so select_latest would drop all
frames". Select the runs before the merge, group by `run.id` before it so
that each merged group holds one run, or use **Points**, whose points
still know their runs.

Points lose their runs too where new points are made from frames without
a run: a second reduce, or a [resample](resample.md) after such a merge.
Then **Points** gets the problem as well, and only selecting the runs
before the first merge helps. On the groups of a [match](#after-a-match),
the editor checks the frames of every input.

## What a select latest produces

The same tree as its input, with less in it. Frames and points keep their
order. A frame that loses all its points is removed, and so is a group
that loses all its frames.

On the seeded data, the source of the screenshots reads the load times of
the 10 latest nightly runs on `pixel-8-lab-1`, 203 frames. The group by
case makes 16 groups: 8 cases in the old and 8 in the new version of the
scenario. Select latest with 1 run then keeps, in each group, the frames
of its latest run:

- For the new scenario version, the run of 2026-11-20, with its 3
  repetitions of each case.
- For the old scenario version, the run of 2026-11-14, its last run
  before the new version.
- Except for the large model `city-block.glb` at 20 Mbit/s with meshopt:
  for it, the run of 2026-11-17. In the runs after it, loading did not
  finish, so they have no load time for this case.

A select latest on the source alone, without the group, would keep only
the 19 frames of 2026-11-20, without these cases.

> **Note:** The preview reads only the latest run of each source, so it
> cannot show what select latest drops. The result appears when the chart
> runs.

### After a match

On the groups of a [match](match.md), select latest on **Frames** chooses
the latest runs of **each input on its own**. A reference run that is
older than the runs it is compared with keeps its frame, so a
[combine](combine.md) after it still finds its partner. To keep only the
latest runs of one input, put the select latest before the match.

## Use variables

**Runs** has a **Variable** switch and takes a variable of type number.
The viewer of the chart can then choose how many runs to show. See
[Variables](../variables.md).

## In the chart's JSON

The select latest of the screenshots. `runs` is left out for 1 and
`target` for frames:

```json
{ "id": "latest", "type": "select_latest", "input": "cases" }
```

The 2 latest runs of the points of each frame, with the number from a
variable:

```json
{
  "id": "latest",
  "type": "select_latest",
  "input": "joined",
  "runs": { "var": "runs" },
  "target": "points"
}
```

## Next steps

- [Reduce](reduce.md) turns the frames of each group into statistics such
  as the mean of the latest runs.
- [Match](match.md) pairs the latest runs with a reference.
- [Sort](sort.md) puts the groups in the order the chart should show them.
