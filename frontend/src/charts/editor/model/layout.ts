// Positions for nodes that have none (ADR 0024): a duplicated built-in
// chart or a spec edited as JSON. A column per longest path from a
// source, rows in the order of the spec. Nodes that have a position keep it.
import type { EditorSpec, Position, SpecNode } from './types'

export const columnWidth = 420
export const rowHeight = 300

/** The column of each node: the length of the longest path that reaches it. */
function columns(nodes: readonly SpecNode[]): Map<string, number> {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const depth = new Map<string, number>()
  const visiting = new Set<string>()
  const of = (id: string): number => {
    const known = depth.get(id)
    if (known !== undefined) return known
    const node = byId.get(id)
    // A cycle or a missing input: start a column there.
    if (!node || visiting.has(id)) return 0
    visiting.add(id)
    const inputs = [
      ...(typeof node.input === 'string' ? [node.input] : []),
      ...Object.values(node.inputs ?? {}),
    ].filter((i) => byId.has(i))
    const d = inputs.length ? Math.max(...inputs.map(of)) + 1 : 0
    visiting.delete(id)
    depth.set(id, d)
    return d
  }
  for (const node of nodes) of(node.id)
  return depth
}

/** The spec with a position for every node; unchanged if all have one. */
export function withPositions(spec: EditorSpec): EditorSpec {
  if (spec.nodes.every((n) => n.position)) return spec
  const placed = spec.nodes.filter((n) => n.position)
  // Below the nodes that have a position, so that nothing overlaps.
  const top = placed.length
    ? Math.max(...placed.map((n) => (n.position as Position).y)) + rowHeight
    : 0
  const depth = columns(spec.nodes)
  const rows = new Map<number, number>()
  return {
    ...spec,
    nodes: spec.nodes.map((node) => {
      if (node.position) return node
      const column = depth.get(node.id) ?? 0
      const row = rows.get(column) ?? 0
      rows.set(column, row + 1)
      return { ...node, position: { x: column * columnWidth, y: top + row * rowHeight } }
    }),
  }
}
