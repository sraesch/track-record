# ADR 0024: Node graph editor

**Status:** proposed · **Date:** 2026-11-29

## Context

A chart is a graph of nodes that ends in one visualization
([ADR 0022](0022-chart-and-dashboard-designer.md), FR-22). FR-23 asks for
an editor in the web UI in which that graph is built: nodes are added,
connected and removed, each node has a form for its settings, the graph is
validated while it is edited, and the selected node shows what it produces
on a part of the data, marked as partial
([issue 33](https://github.com/sraesch/track-record/issues/33)). Until now
a chart was written as JSON in a dialog. The frontend has no library for
drawing graphs.

What the library has to meet:

- **Keyboard and screen readers.** A chart must be buildable with the
  keyboard alone. Dragging a node or a connection is a pointer gesture;
  the same must be possible without it.
- **Tests in jsdom.** jsdom has no layout, so a canvas cannot be measured
  or dragged there. The library must either work in jsdom or be easy to
  replace by a fake, as the chart ([ADR 0015](0015-charting-library.md)),
  the expression editor ([ADR 0016](0016-expression-editor.md)) and the
  grid ([ADR 0023](0023-dashboard-grid.md)) are.
- **Styling with Graphite's tokens**
  ([ADR 0019](0019-graphite-design-system.md)), in both color modes.
- **Size:** only the editor needs it; it must be a lazily loaded chunk.
- **Maintenance and license:** maintained, typed, React 19, a permissive
  license.

Options:

- **[React Flow](https://reactflow.dev)** (`@xyflow/react` 13): nodes are
  React components in the DOM, edges SVG. Pan, zoom, dragging nodes,
  dragging connections between handles, selection, deleting with a key.
  Nodes are focusable, can be selected with Enter and moved with the arrow
  keys, with live announcements; all its texts can be replaced
  (`ariaLabelConfig`). Themed with CSS variables (`--xy-*`) and the
  `data-theme` attribute the app already sets on `<html>`. MIT, written in
  TypeScript, maintained, React 18/19. Small dependencies (zustand,
  classcat, `@xyflow/system`).
- **[Rete.js](https://retejs.org)** 2: a framework with plugins for
  rendering (React among others), connections and areas. MIT. More layers
  and plugins than the editor needs; less used with React, and keyboard
  operation is left to the application.
- **A canvas library** (e.g. litegraph): draws on a `<canvas>`. Nothing
  is in the DOM, so neither focus nor screen readers reach the nodes, and
  Graphite's components cannot be used inside them.
- **An own SVG canvas:** no dependency, but pan, zoom, dragging and drawing
  connections would have to be built and maintained here.

## Decision

- **React Flow** draws the graph of the chart editor.
- **Only `src/charts/editor/graph/GraphCanvas.tsx` imports it.** The
  editor loads it lazily with the first graph, as its own chunk (`graph`
  in `vite.config.ts`, with `@xyflow/*`, its `d3-*` packages, zustand,
  classcat and react-compiler-runtime), like
  ECharts and the grid. If the chunk cannot be loaded, the editor works
  without the canvas: the node list and the forms do everything it does.
- **The node list and the forms are the accessible way**, not a fallback:
  a node is added with "Add node" (connected to the selected node),
  connected by choosing its input (or the inputs of a match) in its form,
  renamed and removed in its form. On the canvas, nodes are focusable,
  Enter selects one (and opens its form), the arrow keys move it, and
  Delete or Backspace removes it, only while the focus is on that node
  (React Flow's own delete key listens on the whole page, so it is
  switched off). The head of a node has a button that removes it after
  asking (the dialog is outside React Flow, so its clicks and keys do not
  reach the canvas); the focus then goes to the node list, as after a
  removal in the form. The page scrolls over the canvas; the wheel zooms only
  with Cmd or Ctrl. Edges are not focusable, selectable or deletable,
  since they are changed through the node they lead to: its form, or the
  button on the row of a connected input in the node, which disconnects
  it (an extra input of a match is removed with it). Dragging from the
  output handle of one node to the input handle of another connects
  them, and a connection that would make a cycle or read a visualization
  is refused while dragging.
- **Positions** of nodes are kept in the spec (`position: {x, y}`, which
  evaluation ignores). A node without one (a duplicated built-in chart, a
  spec edited as JSON) gets one from a pure layered layout in
  `src/charts/editor/model/layout.ts`: a column per longest path from a
  source, rows in the order of the spec. No layout library.
- **Settings inside the nodes** (as in the node editors of 3D tools): a
  node shows its type, id and output in its head, then a row per input
  with its connection point (a match also has a "New input" row), then its
  settings. Required settings are always shown. Optional ones are grouped
  into sections (`section` of a setting in `model/catalogue.ts`: runs,
  units, layout, …) that open and close; a section starts open when one
  of its settings is set or has a problem, and which sections are open is
  kept only while the editor is open, not in the spec. Simple settings
  (text, number, choice, yes/no, a column or attribute, group levels) are
  edited in the node with native controls marked `nodrag nokey`, so
  dragging and React Flow's keys leave them alone. The others (lists,
  expressions, the run filter, axes, the combine and the match key) and
  every setting bound to a variable show a one-line summary
  (`graph/summary.ts`); a click opens the setting in a dialog with the
  field of the form. A simple setting that a variable of the chart can
  stand for has a button that opens the same dialog, where its variable
  switch is. The body (`graph/NodeBody.tsx`, with `NodeEditing.tsx` for the
  dialog) does not import React Flow, so it is tested in jsdom; the
  canvas passes it the connection points. The form in the inspector stays
  unchanged and edits the same spec. A node is as wide as its content
  needs, from 232 to 360px; its rows share three columns (label, field,
  icon) through CSS subgrid, so fields line up across rows and sections.
  Dragging its right edge (React Flow's `NodeResizeControl`, horizontal
  only) resizes a node from 232 to 960px; the width is kept in the spec
  (`position.width`) and a double click on the edge removes it, so the
  node fits its content again. Nodes keep the height of their content:
  sections open and close, so a fixed height would cut them off or leave
  them empty.
  The automatic layout spaces columns 420px and rows 300px apart.
- **Styling:** React Flow's stylesheet is imported with the chunk; its
  variables are set from Graphite's tokens in `graph.css`, so both color
  modes follow the app. Nodes are the app's own component on Graphite's
  classes, with `tr-editor-` classes.
- **Texts:** React Flow's labels and announcements are translated through
  `ariaLabelConfig`. Its attribution is shown, as its license asks
  (the "Pro" option to hide it is not used).
- **Tests** replace the canvas with `src/test/fakeGraph.tsx`, which lists
  the nodes and edges it is given and selects a node on click. The editor's
  logic (adding, connecting, removing, renaming, layout, problems per node)
  is pure code in `src/charts/editor/model/` and tested there.

## Consequences

- A new dependency with small ones of its own, loaded only by the editor.
- The canvas cannot be tested in jsdom; its wiring is thin and checked in
  the running app. What it does is reachable through the forms, which are
  tested.
- Positions are part of the spec, so moving a node is a change that a save
  keeps as a new revision.
- Nodes are wider and taller than a label, so a graph takes more room on
  the canvas; closed sections keep them short.
- Edges cannot be selected or deleted on their own; a connection is
  changed where the node that reads it is edited.
