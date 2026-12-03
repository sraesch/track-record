import { describe, expect, it } from 'vitest'
import { withPositions } from './layout'
import type { EditorSpec } from './types'

describe('withPositions', () => {
  it('puts nodes in columns by their longest path from a source', () => {
    const spec: EditorSpec = {
      format: 1,
      nodes: [
        { id: 'runs', type: 'source' },
        { id: 'ref', type: 'source' },
        { id: 'stats', type: 'reduce', input: 'runs' },
        { id: 'pair', type: 'match', inputs: { a: 'stats', b: 'ref' } },
        { id: 'chart', type: 'table', input: 'pair' },
      ],
    }
    const positions = Object.fromEntries(
      withPositions(spec).nodes.map((n) => [n.id, n.position]),
    )
    expect(positions).toEqual({
      runs: { x: 0, y: 0 },
      ref: { x: 0, y: 300 },
      stats: { x: 420, y: 0 },
      pair: { x: 840, y: 0 },
      chart: { x: 1260, y: 0 },
    })
  })

  it('keeps positions and places the others below them', () => {
    const spec: EditorSpec = {
      format: 1,
      nodes: [
        { id: 'runs', type: 'source', position: { x: 50, y: 300 } },
        { id: 'chart', type: 'table', input: 'runs' },
      ],
    }
    const nodes = withPositions(spec).nodes
    expect(nodes[0]?.position).toEqual({ x: 50, y: 300 })
    expect(nodes[1]?.position).toEqual({ x: 420, y: 600 })
  })

  it('returns the spec as it is when all nodes have a position', () => {
    const spec: EditorSpec = { format: 1, nodes: [{ id: 'a', type: 'source', position: { x: 0, y: 0 } }] }
    expect(withPositions(spec)).toBe(spec)
  })

  it('survives cycles and missing inputs', () => {
    const spec: EditorSpec = {
      format: 1,
      nodes: [
        { id: 'a', type: 'filter', input: 'b' },
        { id: 'b', type: 'filter', input: 'a' },
        { id: 'c', type: 'filter', input: 'gone' },
      ],
    }
    expect(withPositions(spec).nodes.every((n) => n.position)).toBe(true)
  })
})
