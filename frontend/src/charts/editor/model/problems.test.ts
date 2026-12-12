import { describe, expect, it } from 'vitest'
import { nodeTypeInfo, nodeTypes } from './catalogue'
import { blocksPreview, indexProblems, otherProblems, problemsAt } from './problems'
import type { EditorSpec } from './types'

const spec: EditorSpec = {
  format: 1,
  nodes: [
    { id: 'runs', type: 'source', metric: 'fps' },
    { id: 'ref', type: 'source', metric: 'fps' },
    { id: 'stats', type: 'reduce', input: 'runs' },
    { id: 'chart', type: 'table', input: 'stats', columns: [] },
  ],
}

describe('indexProblems', () => {
  it('sorts problems to the spec and the nodes', () => {
    const index = indexProblems(spec, [
      { message: 'spec' },
      { node: 'gone', message: 'no such node' },
      { node: 'stats', setting: 'functions[1]', message: 'f' },
      { node: 'stats', message: 'n' },
    ])
    expect(index.spec.map((p) => p.message)).toEqual(['spec', 'no such node'])
    expect(index.byNode.get('stats')?.map((p) => p.message)).toEqual(['f', 'n'])
  })
})

describe('problemsAt', () => {
  const problems = [
    { setting: 'filter.sut_branch', message: '1' },
    { setting: 'filter', message: '2' },
    { setting: 'filterx', message: '3' },
    { setting: 'conditions[0].value', message: '4' },
  ]

  it('finds the problems of a setting and of what it holds', () => {
    expect(problemsAt(problems, 'filter').map((p) => p.message)).toEqual(['1', '2'])
    expect(problemsAt(problems, 'conditions').map((p) => p.message)).toEqual(['4'])
    expect(problemsAt(undefined, 'filter')).toEqual([])
  })

  it('leaves the problems no field shows', () => {
    expect(otherProblems(problems, ['filter', 'conditions']).map((p) => p.message)).toEqual(['3'])
  })
})

describe('blocksPreview', () => {
  it('stops for problems of the node, what it reads and the spec', () => {
    const index = indexProblems(spec, [{ node: 'ref', message: 'x' }])
    expect(blocksPreview(spec, index, 'stats')).toBe(false)
    expect(blocksPreview(spec, index, 'ref')).toBe(true)
    expect(blocksPreview(spec, indexProblems(spec, [{ node: 'runs', message: 'x' }]), 'chart')).toBe(
      true,
    )
    expect(blocksPreview(spec, indexProblems(spec, [{ message: 'x' }]), 'runs')).toBe(true)
  })

  it('does not stop for a missing visualization', () => {
    const missing = indexProblems(spec, [{ setting: 'nodes', message: 'needs a visualization' }])
    expect(blocksPreview(spec, missing, 'runs')).toBe(false)
  })
})

describe('catalogue', () => {
  it('knows every node type with settings to start with', () => {
    expect(nodeTypes).toHaveLength(19)
    // Fields with a kind of their own (combine, matchKey) edit several settings.
    const missing = nodeTypes.flatMap((type) => {
      const info = nodeTypeInfo(type)
      const initial = info.initial()
      return info.fields
        .filter((f) => f.required && !['combine', 'matchKey'].includes(f.field.kind))
        .filter((f) => !(f.name in initial))
        .map((f) => `${type}.${f.name}`)
    })
    expect(missing).toEqual([])
    // Each node gets settings of its own.
    expect(nodeTypeInfo('reduce').initial()).not.toBe(nodeTypeInfo('reduce').initial())
  })
})
