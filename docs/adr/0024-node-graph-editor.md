# ADR 0024: Node graph editor

**Status:** proposed · **Date:** 2026-11-29

## Context

A chart is a graph of nodes that ends in one visualization
([ADR 0022](0022-chart-and-dashboard-designer.md), FR-22). FR-23 asks for
an editor in which that graph is built: nodes added, connected and
removed, a form per node, validation while editing, and a partial preview
of the selected node
([issue 33](https://github.com/sraesch/track-record/issues/33)). Until then
a chart was written as JSON in a dialog, and the frontend had no library
for drawing graphs.

The library has to allow building a chart with keyboard and screen reader
alone, be replaceable by a fake in jsdom tests (as the chart, expression
editor and grid are), take Graphite's tokens in both color modes
([ADR 0019](0019-graphite-design-system.md)), load lazily, and be
maintained, typed, React 19 and permissively licensed.

Options:

- **[React Flow](https://reactflow.dev)** (`@xyflow/react`): nodes are
  React components in the DOM, edges SVG; pan, zoom, dragging nodes and
  connections; focusable nodes with keyboard moves and translatable
  announcements; themed with CSS variables and the `data-theme` the app
  sets. MIT, TypeScript, maintained, small dependencies.
- **[Rete.js](https://retejs.org)** 2: a plugin framework, more layers than
  the editor needs, less used with React, keyboard operation left to the
  application.
- **A canvas library** (e.g. litegraph): nothing in the DOM, so neither
  focus nor screen readers reach the nodes, and Graphite's components
  cannot be used inside them.
- **An own SVG canvas:** no dependency, but pan, zoom, dragging and drawing
  connections would be ours to build and maintain.

## Decision

- **React Flow** draws the graph.
- **Only `GraphCanvas.tsx` imports it**, loaded lazily as its own chunk. If
  it cannot load, the editor works without the canvas.
- **The node list and the forms are the accessible way**, not a fallback:
  everything the canvas does is possible there. On the canvas, nodes are
  focusable and can be selected, moved and removed with the keyboard.
- **Connections are changed through the node that reads them** (its form,
  or a button on the input's row), so edges are not selectable on their
  own. Dragging between handles connects, and a connection that would make
  a cycle is refused while dragging.
- **Node positions and widths are kept in the spec**, which evaluation
  ignores. Nodes without one get a pure layered layout of our own; no
  layout library.
- **Settings are shown inside the nodes**, as in the node editors of 3D
  tools: required ones always, optional ones in sections that open and
  close. Simple settings are edited in place, the others summarized and
  edited in a dialog with the form's field. The node body does not import
  React Flow, so it is tested in jsdom.
- **React Flow's variables are set from Graphite's tokens**, its texts are
  translated, and its attribution is shown as its license asks.
- **The editor's logic is pure code** (`src/charts/editor/model/`), tested
  there; tests replace the canvas with a fake.

## Consequences

- A new dependency with small ones of its own, loaded only by the editor.
- The canvas cannot be tested in jsdom; its wiring is thin and checked in
  the running app, and what it does is reachable through the tested forms.
- Moving a node changes the spec, so a save keeps it as a new revision.
- Nodes with their settings take more room on the canvas; closed sections
  keep them short.
- Edges cannot be selected or deleted on their own.
