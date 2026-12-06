import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { type DslEditorProps } from './DslEditor'
import { infoNode } from './info'

// The setup replaces the editor with a text area; this test needs the real
// one.
vi.unmock('./DslEditor')
const { DslEditor } = await vi.importActual<typeof import('./DslEditor')>('./DslEditor')

const props = (inputs: string[]): DslEditorProps => ({
  value: 'a.mean / b.mean',
  onChange: () => {},
  problems: [],
  names: {
    metrics: [],
    derived: [],
    inputs: inputs.map((name) => ({ name, columns: ['mean'] })),
  },
  mode: 'columns',
  labelledBy: 'label',
  texts: {
    detail: () => '',
    section: (kind) => kind,
    info: () => null,
    placeholder: '',
  },
})

describe('DslEditor', () => {
  it('highlights input names that arrive after it is shown', async () => {
    const { container, rerender } = render(<DslEditor {...props([])} />)
    const keywords = () =>
      [...container.querySelectorAll('.dsl-keyword')].map((e) => e.textContent)
    expect(keywords()).toEqual([])
    // The validation of the graph names the inputs of the match.
    rerender(<DslEditor {...props(['a', 'b'])} />)
    expect(keywords()).toEqual(['a', 'b'])
  })
})

describe('infoNode', () => {
  it('shows what a name is, its signature, text and rows', () => {
    const node = infoNode({
      title: 'series.fps',
      kind: 'series',
      kindLabel: 'series',
      text: 'Frame rate over time.',
      rows: [['Unit', 'fps over s']],
    })
    expect(node.querySelector('.dsl-info-title')?.textContent).toBe('series.fps')
    expect(node.querySelector('.dsl-kind-series')?.textContent).toBe('series')
    expect(node.querySelector('.dsl-info-text')?.textContent).toBe('Frame rate over time.')
    expect(node.querySelector('dd')?.textContent).toBe('fps over s')
    expect(node.querySelector('.dsl-info-signature')).toBeNull()
  })
})
