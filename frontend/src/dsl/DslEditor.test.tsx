import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { type DslEditorProps } from './DslEditor'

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
  kindLabel: (kind) => kind,
  functionInfo: (name) => name,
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
