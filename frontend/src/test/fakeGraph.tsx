import { edgesOf } from '../charts/editor/model/graph'
import type { GraphViewProps } from '../charts/editor/graph/GraphView'

// Stands in for React Flow in tests (setup.ts): jsdom does not lay out, so
// the canvas cannot be measured or dragged. Lists the nodes and the edges
// of the graph; a click on a node selects it. Building a graph is tested
// through the node list and the forms, and on the pure functions of
// src/charts/editor/model.
export function GraphCanvas({ spec, selected, problemCounts, onSelect, label }: GraphViewProps) {
  return (
    <section data-testid="graph" aria-label={label}>
      <ul data-testid="graph-nodes">
        {spec.nodes.map((node) => (
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- a stand-in; the real canvas has keys
          <li
            key={node.id}
            data-selected={node.id === selected || undefined}
            data-problems={problemCounts[node.id] ?? 0}
            onClick={() => onSelect(node.id)}
          >
            {node.id}: {node.type}
          </li>
        ))}
      </ul>
      <ul data-testid="graph-edges">
        {edgesOf(spec).map((edge) => (
          <li key={`${edge.from}->${edge.to}:${edge.input ?? ''}`}>
            {edge.from} → {edge.to}
            {edge.input ? ` (${edge.input})` : ''}
          </li>
        ))}
      </ul>
    </section>
  )
}
