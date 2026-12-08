---
order: 9
---

# Match

A match relates the [frames](../../glossary.md#frame) of two or more inputs
that belong together, for example each result of an experiment and the
same case in a baseline run. It is how a chart compares against a
reference: a run, a device or a version of the system under test.

A match takes the frames of its first input, **a**, and looks for a
[**partner**](../../glossary.md#partner) in each of its other inputs: the frame whose attributes are
the same, apart from the ones you leave out of the **key**. Each frame of
`a` becomes a group that holds it and its partners. A
[Combine](combine.md) after the match then computes with them, for example
the difference `a - b.mean`.

![The chart editor with the match "pairs" selected: the sources experiment and baseline on the canvas, the baseline grouped by case and combined to means, both read by the match, which a combine and a table follow; the preview shows 22 groups, each with a frame from input a and one from input b](images/match-editor.png)

The example on this page compares the experiment run (tag `experiment`)
with the baseline run (tag `baseline`) on `macbook-m3-lab-1`:

| Node | What it does |
|---|---|
| `experiment` | A [source](source.md) of `load_time` in the experiment run: one frame per sample, 22 frames. |
| `baseline` | A source of `load_time` in the baseline run on the same device. |
| `cases` and `means` | A [group](group.md) by `case` and a [combine](combine.md) with the function `mean`: one frame per case with the mean of its samples. |
| `pairs` | The match: each sample of the experiment gets the mean of the same case in the baseline. |
| `change` | A combine with the expressions `a - b.mean` and `(a - b.mean) / b.mean`. |
| `table` | A [table](table.md) of the results. |

## Add a match

In the chart editor, select the node whose frames you want to compare,
then click **Match** under **Add node**. The new match reads the selected
node as input `a`. Add the other inputs on the **Node** tab under
**Inputs**, or on the canvas: connect a node to the row **New input** of
the match.

A match needs **at least two inputs**. It can have more, for example a
baseline run and a second device; each frame of `a` then gets one partner
from each of them.

The inputs of a match usually start at **different sources**. Each source
is read on its own, and the match is where their frames meet. Two inputs
can also come from the same source, for example from two
[filters](filter.md) that pick different runs of it.

## Settings

| Setting | Required | What it does |
|---|---|---|
| **Id** | yes | The name of the node in the graph. |
| **Inputs** | yes | The nodes to match, each under a name. `a` is the input whose frames get partners. |
| **Key** | no | The attributes that must be equal for frames to be partners: **All attributes except** some (the default, with none left out) or **Only the attributes** you name. |
| **Frames without a partner** | no | **Drop** them (the default) or **Keep** them. |

On the canvas, the key and **Frames without a partner** are in the section
**Matching** of the node.

### Inputs

Each input has a **name** and the **node** it reads. The first input is
always `a`; its frames are the ones that get partners, and the output keeps
its order and its groups. **Add input** adds the next one, `b`, `c`, and so
on, and **×** removes it.

![The Inputs of the match: input a reads experiment (Source), input b reads means (Combine), and the button Add input](images/match-inputs.png)

The names are how later nodes refer to the inputs: a
[Combine](combine.md) writes `b.mean` for the column `mean` of the partner
from input `b`, and `b.run.id` for an attribute of it. Choose names that
say what an input is, such as `ref` or `baseline`. A name starts with a
letter or `_` and has letters, digits and `_`. It cannot be `x` or a name
that attributes start with, such as `run`, `sut` or `param`, so that
`b.sut.id` stays clear. When you rename an input, the expressions and
settings of the nodes below the match follow: `b.mean` becomes
`ref.mean`.

Another input may hold **at most one frame per key**: a frame of `a` can
have only one partner from each input. Reduce such an input to one frame
per key first, as the example does with the means of the baseline. If two
of its frames have the same key, the run fails and names the key:

![The preview with the error The chart run failed, at node pairs: input b has two frames with the key asset.city-block.glb = …, device.name = "macbook-m3-lab-1", param.bandwidth = 20 Mbit/s, param.pipeline = "draco", scenario.name = "progressive-load", scenario.version = 2: a frame of a can have only one partner per input; group and merge them first, or change the key](images/match-two-partners.png)

Input `a` has no such limit: in the example, the three samples of a case
in the experiment all get the same mean of the baseline as partner.

### Key

The key decides which frames are partners. With **All attributes except**,
a frame of another input is a partner if it has the same values as the
frame of `a` in every attribute of the frame of `a` except the ones you
list. With **Only the attributes**, only the listed attributes have to be
equal.

![The Key setting: All attributes except, with the entries run and sample, and the field Add to Except](images/match-key.png)

An entry is an attribute (`device.name`) or a family of attributes, which
stands for all of them:

| Family | Attributes |
|---|---|
| `run` | The run and everything it shares: `run.*`, `suite.*`, `sut.*` and `environment.id`. |
| `case` | `scenario.name`, `scenario.version`, `asset.<name>` and `param.<name>`. |
| `device` | `device.name` and `device.details`. |
| `sample` | `case_execution.id`, `test_case.id` and `sample.*`. |

The attributes `source` and `metric`, which say which source a frame comes
from, never count, so that frames of two sources can match.

Leave out what differs between the frames you want to relate, and keep
what must be the same:

| To compare | Key |
|---|---|
| Against a reference run, case by case | All attributes except `run`, `sample` |
| Against a reference device, in the same run | All attributes except `device`, `sample` |
| Against another value of a parameter | All attributes except `param.pipeline`, `sample` |
| Only by case and device | Only the attributes `case`, `device.name` |

`sample` is in almost every key: the samples of two runs are different
samples, with different ids, so with `sample` in the key nothing would
match. Without any entry in **Except**, the key is every attribute, and
frames of different runs never have a partner.

Values compare as in a [group](group.md): `10` equals `10.0`, and the same
value in two units is two keys. Keep `case` in the key to compare like
with like: a new scenario version is a different case, and its frames do
not find a partner in a run of the old version.

> **Tip:** If nothing matches, compare the attributes of a frame of `a` and
> a frame of the other input in the preview. Every attribute that the frame
> of `a` has and that is not in **Except** must have the same value in the
> partner. In the example, `device.details` is in the key, so a baseline
> measured after an update of the device's OS would not match.

### Frames without a partner

A frame of `a` that finds no partner in one of the other inputs is
**dropped** by default: it does not appear in the output. **Keep** keeps
it, in a group without that partner.

![The list Frames without a partner, opened, with the options Default (Drop), Drop and Keep](images/match-unmatched.png)

Use **Keep** when the frames of `a` matter on their own, for example when
the chart should show every result and its difference where a reference
exists. A [Combine](combine.md) after the match gives **no value** for
every expression that needs the missing partner: a difference to nothing
is not computable. For this picture, the baseline also has the condition
**Parameters** `bandwidth=100`, so the group of a case at 20 Mbit/s holds
only the frame from input `a`:

![The preview of the match with Keep: 22 groups, the first of a case at 20 Mbit/s with 1 frame, from input a](images/match-keep.png)

Frames of the other inputs that no frame of `a` chooses are not in the
output either way.

## What a match produces

The output is the tree of input `a`, in which every frame is replaced by a
**group**: the frame itself and its partners. The **key** of the group is
made of the attributes that the frames had to share, with their values.
Each frame in it says which input it comes from.

![The preview of the match: 22 groups; the first group's key with the asset, device.details 4, device.name macbook-m3-lab-1, param.bandwidth 20 Mbit/s, param.pipeline meshopt, scenario.name progressive-load and scenario.version 2; 2 frames: frame 1 from input a with its attributes and the value 9.006 s, frame 2 from input b with the attributes of the baseline run and the columns mean 8.376 s, n 3 and n_no_value 0](images/match-preview.png)

- The frames keep their columns, points and attributes. The partner from
  `b` in the example still has its own `run.id` and `sut.branch`.
- Groups that `a` had before the match stay. The match adds one level
  below them, so a chart that groups by device before the match keeps one
  group per device.
- The output of a match is meant for a [Combine](combine.md) with
  expressions, which turns each group into one frame again. A match cannot
  read the output of another match: combine the first match before you
  match again.

## Use variables

The list of the key (**Except** or **Only**) can be a variable of the type
**list of attributes**, for example to let the viewer choose what to
compare along. Turn on the **Variable** switch next to the list for the
whole list, or add such a variable as one entry of the list; its
attributes then join the fixed ones. The inputs and
**Frames without a partner** take no variable. See
[Variables](../variables.md).

## Limits

- At most one partner per input and frame of `a`; more is an error that
  names the key.
- No match within a match: combine the first one before you match again.
- The groups a match makes count toward the budget of points of a run,
  like every frame.

## In the chart's JSON

**Edit as JSON** shows the match of the example like this:

```json
{
  "id": "pairs",
  "type": "match",
  "inputs": { "a": "experiment", "b": "means" },
  "except": ["run", "sample"]
}
```

`only` takes the place of `except` for **Only the attributes**, and
`"unmatched": "keep"` keeps frames without a partner. The whole example:

```json
{
  "format": 1,
  "variables": [],
  "nodes": [
    { "id": "experiment", "type": "source", "metric": "load_time",
      "filter": { "tag": ["experiment"] } },
    { "id": "baseline", "type": "source", "metric": "load_time",
      "filter": { "tag": ["baseline"], "client_device": "macbook-m3-lab-1" } },
    { "id": "cases", "type": "group", "input": "baseline", "by": ["case"] },
    { "id": "means", "type": "combine", "input": "cases", "functions": ["mean"] },
    { "id": "pairs", "type": "match", "inputs": { "a": "experiment", "b": "means" },
      "except": ["run", "sample"] },
    { "id": "change", "type": "combine", "input": "pairs",
      "expressions": [
        { "name": "difference", "expression": "a - b.mean" },
        { "name": "relative", "expression": "(a - b.mean) / b.mean", "unit": "%" }
      ] },
    { "id": "table", "type": "table", "input": "change",
      "columns": ["param.bandwidth", "param.pipeline", "sample.repetition",
                  "a", "b.mean", "difference", "relative"] }
  ]
}
```

The [chart spec](../../../../../../../docs/rest/chart-spec.md#nodes)
describes the JSON of all nodes, as the server, the REST API and MCP read it.

## Next steps

- [Combine](combine.md) computes differences, ratios and other
  expressions from each frame and its partners.
- [Group](group.md), [Reduce](reduce.md) and [Combine](combine.md) with
  functions reduce an input to one frame per key before the match.
- [Select latest](select-latest.md) picks the latest run of a reference.
- [Flatten](flatten.md#after-a-match) puts each frame next to its
  partners in one list, where the inputs have the same columns. A
  [Group](group.md) followed by a [Reduce](reduce.md#after-a-match)
  reduces each input on its own.
- A [Single value](value.md#compare-with) shows a value against its
  reference.
