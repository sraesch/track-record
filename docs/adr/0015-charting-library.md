# ADR 0015: Charting library

**Status:** proposed · **Date:** 2026-11-22 · colors from Graphite's tokens
since [ADR 0019](0019-graphite-design-system.md)

## Context

The web UI needs charts: series of a sample on the case execution page,
series overlays with percentile bands (FR-19) and trends with markers for
annotations and changes (FR-18). [ADR 0010](0010-frontend-scaffold.md) and
[ADR 0011](0011-ui-shell.md) left the library open.

What the charts have to handle:

- **Volume:** up to ~10k points per series (NFR-3). The server downsamples
  to one or two thousand points per line, but a chart has several lines.
- **Each line has its own x values.** Samples are not on a common grid;
  aligning them is an explicit operation (FR-19).
- **Bands, marks and zoom:** filled areas between lines, vertical marks and
  labelled points on a time axis, zoom into a long series.
- **Light and dark themes**, whose colors are CSS variables a canvas cannot
  read.
- **Accessibility:** a description for screen readers, numbers available
  as text.

Options (bundle: minified and gzipped line chart with tooltip, legend and
reference lines, November 2026):

- **Apache ECharts 6** (~213 kB, tree-shaken): own x per line, bands,
  marks and zoom built in, `aria` support, Apache project. Largest bundle.
- **Recharts 3** (~139 kB): own x per line, but renders every point
  through React and SVG; several lines of a thousand points get slow.
- **MUI X Charts 9** (~118 kB): fits the theme best, but every line needs
  the same x values, and zoom is in the paid tier.
- **uPlot 1.6** (~24 kB): smallest and fastest, but one shared x array, and
  tooltips, legends, marks and accessibility would all be our code; one
  maintainer.
- **visx / Nivo:** visx is a toolkit for building a chart library, more
  code than we want to own; Nivo has neither fast per-line x values nor the
  marks we need.

## Decision

- **Apache ECharts 6**, tree-shaken through `echarts/core` with only the
  charts, components and renderer we use.
- **Our own thin wrapper**, not `echarts-for-react`: a few dozen lines, and
  we control updates and the ECharts version.
- **Loaded lazily as its own chunk**: only pages with a chart load it, and
  it stays cached across app releases.
- **Colors resolved from the theme in code** (`useChartColors`), and
  options rebuilt when the color scheme changes; ECharts themes are not
  used.
- **Canvas renderer:** many long lines draw faster on a canvas than as SVG.
- **Accessibility:** every chart has a translated description, and the
  numbers stay available as text next to it.
- **Options are built in pure, unit-tested functions**; component tests
  replace the canvas chart (jsdom has no canvas).
- **Downsampling stays on the server** (`max_points`).

## Consequences

- New dependency `echarts` (with `zrender`): about 175 kB gzipped for the
  components in use, loaded only on pages with charts.
- Chart texts come from our translations; ECharts' own texts are not
  shown.

## When to revisit

The chart chunk becomes a problem for load times, or charts with many more
lines (e.g. overlays across hundreds of runs) are too slow on a canvas
(then: uPlot or WebGL rendering for those views).
