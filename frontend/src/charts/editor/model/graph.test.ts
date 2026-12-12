import { describe, expect, it } from 'vitest'
import {
  addNode,
  connect,
  connectable,
  edgesOf,
  freeId,
  idProblem,
  inputNameProblem,
  moveNode,
  nextInputName,
  nodeWidths,
  removeNode,
  renameMatchInput,
  resizeNode,
  renameVariable,
  renameNode,
  setInput,
  setSetting,
  setSettings,
  setVariables,
  toEditorSpec,
  upstream,
  withoutPositions,
} from './graph'
import { emptySpec, type EditorSpec } from './types'

const trend: EditorSpec = {
  format: 1,
  nodes: [
    { id: 'runs', type: 'source', metric: 'fps', position: { x: 0, y: 0 } },
    { id: 'stats', type: 'reduce', input: 'runs', functions: ['mean'] },
    { id: 'ref', type: 'source', metric: 'fps' },
    { id: 'pair', type: 'match', inputs: { a: 'stats', b: 'ref' } },
    { id: 'chart', type: 'line', input: 'pair', x: 'run.started_at', y: 'mean' },
  ],
}

describe('toEditorSpec', () => {
  it('takes a spec with known node types and keeps other keys', () => {
    const spec = toEditorSpec({
      format: 1,
      nodes: [{ id: 'a', type: 'source', metric: 'x', extra: 1 }],
    })
    expect(spec?.nodes[0]).toEqual({ id: 'a', type: 'source', metric: 'x', extra: 1 })
  })

  it('keeps another format, so that validation reports it', () => {
    expect(toEditorSpec({ format: 2, nodes: [] })?.format).toBe(2)
    expect(toEditorSpec({ nodes: [] })?.format).toBe(1)
  })

  it('rejects what is not a chart', () => {
    expect(toEditorSpec(null)).toBeUndefined()
    expect(toEditorSpec([])).toBeUndefined()
    expect(toEditorSpec({ nodes: 'x' })).toBeUndefined()
    expect(toEditorSpec({ nodes: [{ id: 'a', type: 'wat' }] })).toBeUndefined()
    expect(toEditorSpec({ nodes: [{ type: 'source' }] })).toBeUndefined()
    expect(toEditorSpec({ nodes: [], variables: {} })).toBeUndefined()
  })
})

describe('addNode', () => {
  it('starts a graph with a source at the origin', () => {
    const { spec, id } = addNode(emptySpec(), 'source')
    expect(id).toBe('source')
    expect(spec.nodes[0]).toMatchObject({
      id: 'source',
      type: 'source',
      metric: '',
      position: { x: 0, y: 0 },
    })
    expect(spec.nodes[0]).not.toHaveProperty('input')
  })

  it('places a node where it was dropped', () => {
    const { spec, id } = addNode(trend, 'reduce', 'runs', { x: 600, y: 320 })
    const node = spec.nodes.find((n) => n.id === id)
    expect(node).toMatchObject({ input: 'runs', position: { x: 600, y: 320 } })
  })

  it('connects a new node to the one after which it is added', () => {
    const { spec, id } = addNode(trend, 'reduce', 'runs')
    expect(id).toBe('reduce')
    const node = spec.nodes.find((n) => n.id === 'reduce')
    expect(node).toMatchObject({ input: 'runs', functions: ['mean'] })
    expect(node?.position).toEqual({ x: 420, y: 0 })
  })

  it('reads a node as input a of a match', () => {
    const { spec } = addNode(trend, 'match', 'stats')
    expect(spec.nodes.at(-1)?.inputs).toEqual({ a: 'stats' })
  })

  it('does not read a visualization or let a source read anything', () => {
    expect(addNode(trend, 'filter', 'chart').spec.nodes.at(-1)).not.toHaveProperty('input')
    expect(addNode(trend, 'source', 'runs').spec.nodes.at(-1)).not.toHaveProperty('input')
  })

  it('finds a place that is free', () => {
    let spec = addNode(trend, 'filter', 'runs').spec
    spec = addNode(spec, 'derive', 'runs').spec
    expect(spec.nodes.at(-2)?.position).toEqual({ x: 420, y: 0 })
    expect(spec.nodes.at(-1)?.position).toEqual({ x: 420, y: 300 })
  })

  it('numbers ids that are taken', () => {
    expect(freeId(trend, 'runs')).toBe('runs_2')
    expect(freeId(trend, 'filter')).toBe('filter')
  })
})

describe('removeNode', () => {
  it('removes the node and the inputs that read it', () => {
    const spec = removeNode(trend, 'stats')
    expect(spec.nodes.map((n) => n.id)).toEqual(['runs', 'ref', 'pair', 'chart'])
    expect(spec.nodes.find((n) => n.id === 'pair')?.inputs).toEqual({ b: 'ref' })
    expect(removeNode(trend, 'pair').nodes.find((n) => n.id === 'chart')).not.toHaveProperty(
      'input',
    )
  })
})

describe('renameNode', () => {
  it('rewrites the inputs that name it', () => {
    const spec = renameNode(trend, 'stats', 'means')
    expect(spec.nodes[1]?.id).toBe('means')
    expect(spec.nodes.find((n) => n.id === 'pair')?.inputs).toEqual({ a: 'means', b: 'ref' })
  })

  it('refuses an empty or taken id', () => {
    expect(idProblem(trend, 'stats', ' ')).toBe('empty')
    expect(idProblem(trend, 'stats', 'runs')).toBe('taken')
    expect(idProblem(trend, 'stats', 'stats')).toBeUndefined()
    expect(renameNode(trend, 'stats', 'runs')).toBe(trend)
  })
})

describe('connections', () => {
  it('lists edges with the names of match inputs', () => {
    expect(edgesOf(trend)).toEqual([
      { from: 'runs', to: 'stats' },
      { from: 'stats', to: 'pair', input: 'a' },
      { from: 'ref', to: 'pair', input: 'b' },
      { from: 'pair', to: 'chart' },
    ])
  })

  it('knows what a node reads', () => {
    expect([...upstream(trend, 'chart')].sort()).toEqual(['pair', 'ref', 'runs', 'stats'])
    expect(upstream(trend, 'runs').size).toBe(0)
  })

  it('refuses cycles, reading a visualization and inputs of sources', () => {
    expect(connectable(trend, 'stats', 'runs')).toBe(false)
    expect(connectable(trend, 'chart', 'stats')).toBe(false)
    expect(connectable(trend, 'pair', 'stats')).toBe(false)
    expect(connectable(trend, 'ref', 'stats')).toBe(true)
    expect(connectable(trend, 'stats', 'stats')).toBe(false)
  })

  it('connects as the input, or the next input of a match', () => {
    expect(connect(trend, 'ref', 'stats').nodes[1]?.input).toBe('ref')
    expect(connect(trend, 'runs', 'pair').nodes[3]?.inputs).toEqual({
      a: 'stats',
      b: 'ref',
      c: 'runs',
    })
    expect(connect(trend, 'stats', 'runs')).toBe(trend)
  })

  it('sets and clears an input', () => {
    expect(setInput(trend, 'stats', undefined).nodes[1]).not.toHaveProperty('input')
    expect(setInput(trend, 'stats', 'ref').nodes[1]?.input).toBe('ref')
  })
})

describe('match input names', () => {
  it('takes identifiers that do not start attributes', () => {
    expect(inputNameProblem(['a'], 'b')).toBeUndefined()
    expect(inputNameProblem(['a'], 'a')).toBe('taken')
    expect(inputNameProblem(['a'], 'a', 'a')).toBeUndefined()
    expect(inputNameProblem([], 'x')).toBe('reserved')
    expect(inputNameProblem([], 'sut')).toBe('reserved')
    expect(inputNameProblem([], '1b')).toBe('identifier')
  })

  it('picks the next free letter, never x', () => {
    expect(nextInputName(['a', 'b'])).toBe('c')
    expect(nextInputName([...'abcdefghijklmnopqrstuvw'])).toBe('y')
  })

  it('renames an input', () => {
    expect(renameMatchInput(trend, 'pair', 'b', 'ref').nodes[3]?.inputs).toEqual({
      a: 'stats',
      ref: 'ref',
    })
    expect(renameMatchInput(trend, 'pair', 'b', 'a').nodes[3]?.inputs).toEqual({
      a: 'stats',
      b: 'ref',
    })
  })

  it('renames the references to an input below the match', () => {
    const spec: EditorSpec = {
      format: 1,
      nodes: [
        ...trend.nodes.slice(0, 4),
        {
          id: 'diff',
          type: 'combine',
          input: 'pair',
          expressions: [
            { name: 'd', expression: 'a.mean - b.mean + b + max(a.b, 1)' },
          ],
        },
        {
          id: 'chart',
          type: 'line',
          input: 'diff',
          x: 'b.run.started_at',
          y: 'd',
          color: ['b.param.size', { var: 'b.x' }],
        },
      ],
    }
    const out = renameMatchInput(spec, 'pair', 'b', 'ref')
    expect(out.nodes[4]?.expressions).toEqual([
      { name: 'd', expression: 'a.mean - ref.mean + ref + max(a.b, 1)' },
    ])
    expect(out.nodes[5]).toMatchObject({
      x: 'ref.run.started_at',
      y: 'd',
      color: ['ref.param.size', { var: 'b.x' }],
    })
    // Nodes above the match keep their settings.
    expect(out.nodes[0]).toBe(spec.nodes[0])
  })
})

describe('settings', () => {
  it('sets and removes a setting', () => {
    expect(setSetting(trend, 'runs', 'unit', 'ms').nodes[0]?.unit).toBe('ms')
    expect(setSetting(trend, 'runs', 'metric', undefined).nodes[0]).not.toHaveProperty('metric')
    expect(() => setSetting(trend, 'runs', 'input', 'x')).toThrow('input is not a setting')
  })

  it('replaces settings and keeps the envelope', () => {
    const spec = setSettings(trend, 'stats', () => ({ functions: ['median'] }))
    expect(spec.nodes[1]).toEqual({ id: 'stats', type: 'reduce', input: 'runs', functions: ['median'] })
  })

  it('rounds positions', () => {
    expect(moveNode(trend, 'runs', { x: 10.4, y: 3.6 }).nodes[0]?.position).toEqual({ x: 10, y: 4 })
  })

  it('keeps the width of a node it moves', () => {
    const wide = resizeNode(trend, 'runs', 480)
    expect(moveNode(wide, 'runs', { x: 5, y: 6 }).nodes[0]?.position).toEqual({ x: 5, y: 6, width: 480 })
  })

  it('resizes a node within limits and back to its content', () => {
    const at = (spec: EditorSpec, id: string) => spec.nodes.find((n) => n.id === id)?.position
    expect(at(resizeNode(trend, 'runs', 480.6), 'runs')).toEqual({ x: 0, y: 0, width: 481 })
    expect(at(resizeNode(trend, 'runs', 10), 'runs')?.width).toBe(nodeWidths.min)
    expect(at(resizeNode(trend, 'runs', 5000), 'runs')?.width).toBe(nodeWidths.max)
    expect(at(resizeNode(resizeNode(trend, 'runs', 480), 'runs', undefined), 'runs')).toEqual({
      x: 0,
      y: 0,
    })
    // A node without a position gets one.
    expect(at(resizeNode(trend, 'ref', 300), 'ref')).toEqual({ x: 0, y: 0, width: 300 })
  })

  it('leaves out an empty list of variables', () => {
    expect(setVariables(trend, [])).not.toHaveProperty('variables')
    expect(setVariables(trend, [{ name: 'v', type: 'text' }]).variables).toHaveLength(1)
  })
})

describe('variables and positions', () => {
  it('renames a variable with every setting it stands for', () => {
    const spec: EditorSpec = {
      format: 1,
      variables: [{ name: 'b', type: 'text' }, { name: 'c', type: 'text' }],
      nodes: [
        { id: 'runs', type: 'source', metric: 'x', filter: { sut_branch: { var: 'b' } } },
        { id: 'g', type: 'group', input: 'runs', by: ['run', { var: 'b' }, { var: 'c' }] },
      ],
    }
    const next = renameVariable(spec, 'b', 'branch')
    expect(next.variables?.map((v) => v.name)).toEqual(['branch', 'c'])
    expect(next.nodes[0]?.filter).toEqual({ sut_branch: { var: 'branch' } })
    expect(next.nodes[1]?.by).toEqual(['run', { var: 'branch' }, { var: 'c' }])
  })

  it('leaves out positions', () => {
    expect(withoutPositions(trend).nodes[0]).not.toHaveProperty('position')
    expect(trend.nodes[0]).toHaveProperty('position')
  })
})
