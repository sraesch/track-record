# ADR 0023: Dashboard grid

**Status:** proposed · **Date:** 2026-11-29

## Context

A dashboard arranges charts ([ADR 0022](0022-chart-and-dashboard-designer.md),
FR-25). Each placement has a `layout` with `x`, `y`, `w` and `h` in grid
cells. The dashboard page
([issue 35](https://github.com/sraesch/track-record/issues/35)) has to draw
the charts on that grid and let people move and resize them while editing.
The frontend had no grid or drag-and-drop library.

The grid has to draw placements with charts that fill their cell, let
people drag, resize and push others aside as in other dashboard tools,
work without a pointer, fit narrow screens, and not weigh on pages without
a dashboard.

Options:

- **CSS grid with fields** for x, y, w and h: no dependency, but moving a
  chart takes several clicks, and the app would push other charts aside
  itself.
- **[react-grid-layout](https://github.com/react-grid-layout/react-grid-layout)**
  2.x: draggable, resizable items with compaction, TypeScript, MIT,
  maintained, React 18/19. Its layout `{i, x, y, w, h}` is the shape of a
  placement.
- **A drag-and-drop toolkit** (dnd-kit): flexible, but grid, collisions and
  resizing would be built on top.

## Decision

- **react-grid-layout** draws and edits the grid.
- **A placement's `layout` is used as is**, in cells of a 12-column grid.
- **Charts are compacted upwards**, when shown and while editing, so there
  are no holes. The editor keeps its layout compacted itself, so the saved
  layout is what the editor showed.
- **Fields for the selected placement** (column, row, width, height) are
  the accessible way to move and resize, not a fallback; they behave like
  dragging.
- **Narrow screens show the charts stacked** in reading order, without the
  library; on the grid, too, the page order follows reading order, so the
  tab order follows what is seen.
- **Only `GridLayout.tsx` imports the library**, loaded lazily as its own
  chunk; if it cannot load, the charts are shown stacked.
- **Placing, ordering and clamping are pure functions**
  (`src/dashboards/placement.ts`); tests replace the grid with a fake,
  since jsdom cannot lay out or drag.

## Consequences

- A new dependency with small ones of its own, loaded only on dashboards.
- A layout written through the API with holes is shown without them, and
  stored compacted once the dashboard is saved from the editor.
- Narrow screens cannot edit by dragging; the fields still work.
