import { describe, expect, it } from 'vitest'
import { editorReducer, initialState, saved } from './editorState'
import type { EditorSpec } from './model/types'

const spec: EditorSpec = {
  format: 1,
  nodes: [
    { id: 'runs', type: 'source', metric: 'fps' },
    { id: 'chart', type: 'table', input: 'runs', columns: ['y'] },
  ],
}

describe('editorReducer', () => {
  it('starts with positions for every node and nothing selected', () => {
    const state = initialState('T', '', spec)
    expect(state.spec.nodes.every((n) => n.position)).toBe(true)
    expect(state.selected).toBeUndefined()
  })

  it('selects only nodes that exist', () => {
    const state = initialState('T', '', spec)
    expect(editorReducer(state, { type: 'select', id: 'runs' }).selected).toBe('runs')
    expect(editorReducer(state, { type: 'select', id: 'gone' }).selected).toBeUndefined()
  })

  it('keeps, moves or clears the selection with a changed spec', () => {
    const state = { ...initialState('T', '', spec), selected: 'runs' }
    const without = { ...spec, nodes: spec.nodes.slice(1) }
    expect(editorReducer(state, { type: 'spec', spec }).selected).toBe('runs')
    expect(editorReducer(state, { type: 'spec', spec: without }).selected).toBeUndefined()
    expect(editorReducer(state, { type: 'spec', spec, selected: 'chart' }).selected).toBe('chart')
    expect(editorReducer(state, { type: 'spec', spec, selected: null }).selected).toBeUndefined()
  })

  it('places the nodes of a replaced spec', () => {
    const state = initialState('T', '', { format: 1, nodes: [] })
    const next = editorReducer(state, { type: 'replace', spec })
    expect(next.spec.nodes.map((n) => n.position)).toEqual([
      { x: 0, y: 0 },
      { x: 320, y: 0 },
    ])
  })

  it('compares what a save sends, without surrounding spaces', () => {
    const state = initialState('T', 'd', spec)
    expect(saved({ ...state, title: ' T ' })).toBe(saved(state))
    expect(saved({ ...state, title: 'U' })).not.toBe(saved(state))
  })
})
