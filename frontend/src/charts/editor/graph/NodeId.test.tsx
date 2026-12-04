import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { EditorSpec } from '../model/types'
import { NodeEditingProvider } from './NodeEditing'
import { NodeId } from './NodeId'

const initial: EditorSpec = {
  nodes: [
    { id: 'runs', type: 'source', settings: { metric: 'load_time' } },
    { id: 'stats', type: 'aggregate', input: 'runs' },
    { id: 'chart', type: 'chart', input: 'stats' },
  ],
} as unknown as EditorSpec

function show() {
  const latest: { spec: EditorSpec; selected?: string } = { spec: initial }
  function Heads() {
    const [spec, setSpec] = useState(initial)
    return (
      <NodeEditingProvider
        spec={spec}
        shapes={{}}
        problems={new Map()}
        names={{ metrics: [], derived: [] }}
        onChange={(next, selected) => {
          setSpec(next)
          latest.spec = next
          latest.selected = selected
        }}
      >
        {spec.nodes.map((node) => (
          <NodeId key={node.id} id={node.id} />
        ))}
      </NodeEditingProvider>
    )
  }
  render(<Heads />)
  return { user: userEvent.setup(), latest }
}

describe('NodeId', () => {
  it('renames the node and the nodes that read it, and selects it', async () => {
    const { user, latest } = show()
    await user.click(screen.getByRole('button', { name: 'Rename runs' }))
    const field = screen.getByRole('textbox', { name: 'Id' })
    await user.clear(field)
    await user.type(field, 'loads{Enter}')
    expect(latest.spec.nodes.map((n) => n.id)).toEqual(['loads', 'stats', 'chart'])
    expect(latest.spec.nodes[1]).toMatchObject({ input: 'loads' })
    expect(latest.selected).toBe('loads')
    expect(screen.getByRole('button', { name: 'Rename loads' })).toBeInTheDocument()
  })

  it('renames when the field is left', async () => {
    const { user, latest } = show()
    await user.click(screen.getByRole('button', { name: 'Rename stats' }))
    const field = screen.getByRole('textbox', { name: 'Id' })
    await user.clear(field)
    await user.type(field, 'mean')
    await user.tab()
    expect(latest.spec.nodes[1]?.id).toBe('mean')
  })

  it('keeps the id on Escape', async () => {
    const { user, latest } = show()
    await user.click(screen.getByRole('button', { name: 'Rename runs' }))
    await user.type(screen.getByRole('textbox', { name: 'Id' }), 'x{Escape}')
    expect(latest.spec).toBe(initial)
    expect(screen.getByRole('button', { name: 'Rename runs' })).toBeInTheDocument()
  })

  it('refuses an id that another node has, and an empty one', async () => {
    const { user, latest } = show()
    await user.click(screen.getByRole('button', { name: 'Rename runs' }))
    const field = screen.getByRole('textbox', { name: 'Id' })
    await user.clear(field)
    await user.type(field, 'stats{Enter}')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Another node has this id.')
    await user.clear(field)
    expect(screen.getByRole('alert')).toHaveTextContent('An id cannot be empty.')
    await user.tab()
    expect(latest.spec).toBe(initial)
    expect(screen.getByRole('button', { name: 'Rename runs' })).toBeInTheDocument()
  })
})
