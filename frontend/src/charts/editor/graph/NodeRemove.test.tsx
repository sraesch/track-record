import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { EditorSpec } from '../model/types'
import { NodeEditingProvider } from './NodeEditing'
import { NodeRemove } from './NodeRemove'

const initial: EditorSpec = {
  nodes: [
    { id: 'runs', type: 'source', settings: { metric: 'load_time' } },
    { id: 'stats', type: 'aggregate', input: 'runs' },
    { id: 'chart', type: 'chart', input: 'stats' },
  ],
} as unknown as EditorSpec

function show() {
  const latest: { spec: EditorSpec } = { spec: initial }
  function Heads() {
    const [spec, setSpec] = useState(initial)
    return (
      <NodeEditingProvider
        spec={spec}
        shapes={{}}
        problems={new Map()}
        names={{ metrics: [], derived: [] }}
        onChange={(next) => {
          setSpec(next)
          latest.spec = next
        }}
      >
        {spec.nodes.map((node) => (
          <NodeRemove key={node.id} id={node.id} />
        ))}
      </NodeEditingProvider>
    )
  }
  render(<Heads />)
  return { user: userEvent.setup(), latest }
}

describe('NodeRemove', () => {
  it('asks, then removes the node and the inputs that read it', async () => {
    const { user, latest } = show()
    await user.click(screen.getByRole('button', { name: 'Remove stats' }))
    expect(screen.getByRole('dialog', { name: 'Remove stats?' })).toBeInTheDocument()
    expect(latest.spec).toBe(initial)
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(latest.spec.nodes.map((n) => n.id)).toEqual(['runs', 'chart'])
    expect(latest.spec.nodes[1]).not.toHaveProperty('input')
    expect(screen.queryByRole('button', { name: 'Remove stats' })).not.toBeInTheDocument()
  })

  it('keeps the node when the question is cancelled', async () => {
    const { user, latest } = show()
    await user.click(screen.getByRole('button', { name: 'Remove runs' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(latest.spec).toBe(initial)
    expect(screen.getByRole('button', { name: 'Remove runs' })).toBeInTheDocument()
  })
})
