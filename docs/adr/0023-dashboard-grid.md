# ADR 0023: Dashboard grid

**Status:** proposed · **Date:** 2026-11-29

## Context

A dashboard arranges charts ([ADR 0022](0022-chart-and-dashboard-designer.md),
FR-25). Each placement has a `layout` with `x`, `y`, `w` and `h` in cells
of a grid; the server checks only that `w` and `h` are at least 1. The
dashboard page ([issue 35](https://github.com/sraesch/track-record/issues/35))
has to draw the charts on that grid and let people move and resize them
while they edit a dashboard. Until now the frontend had no grid or
drag-and-drop library.

What the grid has to do:

- **Draw** the placements where they are, with charts that fill their cell
  (ECharts redraws on resize, [ADR 0015](0015-charting-library.md)). A
  single chart takes the height of its cell (measured with a
  `ResizeObserver`); several panels keep their own height and the cell
  scrolls.
- **Edit:** drag a chart to another place, resize it, and push the others
  out of the way, as people know it from other dashboard tools.
- **Keyboard and screen readers:** dragging is a pointer gesture; the same
  must be possible without it.
- **Narrow screens:** twelve columns do not fit a phone.
- **Size:** most pages never show a dashboard.

Options:

- **CSS grid and fields** for x, y, w and h, with buttons to move and
  resize. No dependency, but moving a chart takes several clicks, and the
  app would have to push other charts aside itself.
- **[react-grid-layout](https://github.com/react-grid-layout/react-grid-layout)**
  2.x: a grid of draggable, resizable items with compaction, written in
  TypeScript, MIT, maintained, with React 18/19 support. Its layout is a
  list of `{i, x, y, w, h}`, the same shape as a placement.
- **A general drag-and-drop toolkit** (dnd-kit): flexible, but the grid,
  collision handling and resizing would have to be built on top.

## Decision

- **react-grid-layout** draws and edits the grid of a dashboard.
- **12 columns**, a row height of 80 px and a gap of 16 px. A placement's
  `layout` is used as is: cells of that grid. A chart added in the editor
  is 6 × 5 cells (about 460 px high, room for a chart) at the first free
  place.
- Charts are **compacted upwards** (`verticalCompactor`), when shown and
  while editing, so there are no holes. The editor keeps its placements
  compacted (`compactLayouts` in `placement.ts`), also after a change in
  the fields; react-grid-layout leaves such a layout as it is, so the
  saved layout is what the editor showed. A move or resize takes the
  layout of all placements when it ends. Only layouts that overlap, which
  the API allows, may be ordered differently by the two.
- While editing, a chart is moved by its title bar and resized at its
  lower right corner. The **fields of the selected placement** (column,
  row, width, height) do the same with the keyboard; they are the
  accessible way, not a fallback. As with dragging, a chart moved up
  pushes the charts in the way down; a chart moved down passes the rows
  one at a time, and each chart it passes goes up above it. If it would
  float back to its row (e.g. a taller chart is below it), it goes on
  until it stays below the chart it passes. The other charts are
  compacted after each row, as while dragging; a row past the last chart
  puts it at the bottom (`moveToRow` in `placement.ts`). The editor
  makes a chart at most 100 rows high (field and resize handle); a taller
  one saved through the API is shown and kept as it is.
- **Below 900 px** (the `md` breakpoint of `src/ui/media.ts`) the charts are shown one below the
  other in reading order (by row, then column) of the compacted layout,
  without the library. On the grid, too, the charts are in reading order
  in the page, so the tab order follows what is seen.
- The fields apply what is typed when they lose the focus or on Enter,
  if it is a whole number in range; anything else is put back. They then
  show where the chart ended up.
- **Only `src/dashboards/grid/GridLayout.tsx` imports the library.** It is
  loaded lazily by `DashboardGrid` with the first dashboard, as its own
  chunk (`grid` in `vite.config.ts`), like ECharts. If the chunk cannot be
  loaded, the charts are shown stacked.
- Tests replace the grid with `src/test/fakeGrid.tsx`, which lists the
  placements in reading order; jsdom cannot lay out or drag. Placing,
  ordering and clamping are pure functions in `src/dashboards/placement.ts`
  and tested there.

## Consequences

- A new dependency with small ones of its own (react-draggable,
  react-resizable, fast-equals, resize-observer-polyfill, and clsx and
  prop-types with theirs), loaded only on dashboards.
- The layout the server stores is the compacted one once a changed
  dashboard is saved from the editor (an unchanged one is not saved). A layout written through the API with holes is
  shown without them.
- Narrow screens cannot edit by dragging; the fields still work.
- Its stylesheet is imported with the chunk; colors of the placeholder and
  resize handle are overridden with Graphite's tokens in `grid.css`.
