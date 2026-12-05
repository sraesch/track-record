---
order: 10
---

# Charts

A chart reads stored results and draws them. You build it in the **chart
editor** as a graph of **nodes**: [sources](nodes/source.md) read the
results, other nodes filter, group, merge and compare them, and the chart
at the end draws what reaches it.

Data flows through the graph as [frames](../glossary.md#frame): a source
gives one frame per [sample](../glossary.md#sample), and every later node
takes frames and gives frames.

## Nodes

| Node | What it does |
|---|---|
| [Source](nodes/source.md) | Reads a metric from the samples that a run filter picks. Every chart starts with one. |
| [Filter](nodes/filter.md) | Keeps only some frames or points. |
| [Group](nodes/group.md) | Splits the frames into groups, for example one per device. |
| [Reduce](nodes/reduce.md) | Turns the frames of each group into statistics such as the mean. |
| [Concatenate](nodes/concatenate.md) | Joins the frames of a group into one. |
| [Match](nodes/match.md) | Pairs the frames of two inputs, for example to compare against a reference run. |
| [Combine](nodes/combine.md) | Computes new columns from matched frames. |

Pages with a dashed link are not written yet.

## Variables

A chart can leave settings open and get their values when it runs, for
example the device to show. See [Variables](variables.md).
