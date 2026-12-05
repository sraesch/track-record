# ADR 0016: Expression editor for the derived metric DSL

**Status:** proposed · **Date:** 2026-11-22 · colors from Graphite's CSS
variables since [ADR 0019](0019-graphite-design-system.md)

## Context

Derived metrics and chart expressions are written in a small DSL (FR-17a,
[ADR 0009](0009-derived-metric-dsl-and-analysis.md)). A plain text field
works, but:

- names come in three kinds, some need backticks, and functions take named
  arguments: completion avoids most typos;
- the backend validates while typing and points at problems by byte
  offset: they should be marked in the text, not only listed;
- highlighting tells names, functions, units and numbers apart.

Options:

- **CodeMirror 6** (~99 kB gzipped): completion and marks built in,
  accessible `contenteditable`, no Tab trap, themes as CSS so the app's CSS
  variables work; modular and maintained.
- **Monaco** (~1 MB plus web workers): far too large for one-line
  expressions.
- **A text field with our own overlay:** no dependency, but caret and
  overlay alignment are fragile, and completion with its keyboard handling
  would be ours to maintain.

## Decision

- **CodeMirror 6** (`state`, `view`, `commands`, `autocomplete`).
- **No Lezer grammar:** highlighting and completion come from our own
  tokenizer (`src/dsl/syntax.ts`), which keeps the grammar knowledge in one
  small, unit-tested module without CodeMirror.
- **Loaded lazily** as its own chunk. If it cannot load, a plain text field
  takes its place, so expressions can still be edited.
- **Colors from the design system's CSS variables**, so the editor follows
  the color scheme without being rebuilt.
- **Problems from the backend are underlined** while they belong to the
  text on screen, and listed below the editor; byte offsets are converted
  to string indices (`toProblems()`).
- **Tests replace the editor with a text area** (jsdom does not lay out
  text); highlighting and completion are tested on the pure functions.
- **Dependencies resolved to releases at least two weeks old**
  (`npm install --before=<date>`).

## Consequences

- About 99 kB gzipped, loaded only on pages with an expression editor.
- The tokenizer must follow the backend's lexer and function lists
  (`track-record-core::dsl`, and the attribute names of charts).
- Completion offers uploaded metric names for both scalars and series: the
  metrics endpoint does not say which kind a metric is.
