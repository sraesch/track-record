# ADR 0009: Derived metric DSL and analysis

**Status:** proposed · **Date:** 2026-11-21 · the analysis views were
replaced by charts ([ADR 0022](0022-chart-and-dashboard-designer.md)) and
their endpoints removed
([#37](https://github.com/sraesch/track-record/issues/37)); the DSL stays

## Context

FR-17 and FR-17a ask for derived metrics written in a small, safe DSL that
is validated on save, the same in UI, REST API and MCP, and evaluated at
query time so it also applies to historical runs. Derived metrics can use
other derived metrics without cycles. A derived metric can have no value,
which is not missing data (FR-12a). Every metric has a unit, and units in
the catalogue convert (FR-13a). Analysis needs one way to name the metric
of a view, and long operations must stream (NFR-7,
[ADR 0008](0008-backend-service.md)).

When this ADR was written, derived metrics were versioned and analysis was
a set of fixed endpoints. [ADR 0017](0017-derived-metrics-without-versions.md)
removed the versions and [ADR 0022](0022-chart-and-dashboard-designer.md)
replaced the endpoints with charts; this ADR describes the current state.

The language itself (grammar, functions, units, values, limits) is
documented in [Expression language](../rest/derived-metrics.md#expression-language).

## Decision

- **Our own small expression language**, parsed and evaluated in
  `track-record-core::dsl`: numbers with optional units, arithmetic and a
  fixed set of functions over scalars and series. No loops, variables, I/O
  or host-language evaluation, and limits on length and nesting, so it is
  safe to evaluate on the server (FR-17a).
- **Explicit prefixes:** a bare name is an uploaded scalar of the same
  sample, `series.<name>` an uploaded series, `derived.<name>` a derived
  metric. The prefix is required, so a metric uploaded later under the same
  name cannot change what an expression means.
- **Units are inferred and checked** with the dimension algebra of the unit
  catalogue. A number without a unit adapts to its context. A saved derived
  metric declares its unit, and values are converted to it.
- **Units are checked twice:** on save, and per sample on evaluation,
  because the x unit of a series can differ between uploads. Inputs whose
  units no longer fit are a data error for that sample.
- **No value propagates** through every operation; a non-finite result or a
  threshold never reached is no value. A sample that lacks an input is
  **missing**, left out and counted, not no value (FR-12a).
- **`derived.<name>` means the definition at evaluation time**
  ([ADR 0017](0017-derived-metrics-without-versions.md)), so a change
  reaches the metrics built on it (FR-17). Saves reject cycles and changes
  that would make a dependent metric invalid. Evaluation memoizes each
  derived metric per sample.
- **The metric of every chart source is a DSL expression**: an uploaded
  metric, a derived metric or any expression, with an optional unit to
  convert to (FR-13). One language serves saved metrics, charts and MCP.
- **Analysis streams:** chart runs send NDJSON events (`start`,
  `progress`, `result`, `done` or `error`), with request errors as problem
  details before the stream; exports stream the file.

## Consequences

- A chart can name anything the user can write.
- Checking units per sample costs a compile per combination of input units,
  in practice one per run.
- Unitless numbers are convenient but depend on their context; the UI
  should suggest `[unit]` where the meaning matters.
- No cache of series reductions yet: a chart run loads every series it
  needs through the series store. NFR-6 targets are to be measured on the
  reference deployment before adding one (NFR-5).
