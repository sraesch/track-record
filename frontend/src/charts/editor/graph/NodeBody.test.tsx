import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { mockApi, ndjson } from '../../../test/api'
import { createQueryClient } from '../../../api/queryClient'
import type { ChartProblem, EditorSpec, NodeShape } from '../model/types'
import { NodeBody } from './NodeBody'
import { NodeEditingProvider } from './NodeEditing'

const shapes: Record<string, NodeShape> = {
  runs: {
    attributes: ['run.id', 'device.name'],
    columns: [{ name: 'y', unit: 'ms' }],
    levels: [],
  },
}

/** The bodies of the nodes, editing a spec kept in state. */
function Bodies({
  initial,
  problems = new Map(),
  onSpec,
}: {
  initial: EditorSpec
  problems?: ReadonlyMap<string, ChartProblem[]>
  onSpec: (spec: EditorSpec) => void
}) {
  const [spec, setSpec] = useState(initial)
  return (
    <NodeEditingProvider
      spec={spec}
      shapes={shapes}
      problems={problems}
      names={{ metrics: ['load_time'], derived: [] }}
      onChange={(next) => {
        setSpec(next)
        onSpec(next)
      }}
    >
      {spec.nodes.map((node) => (
        <section key={node.id} aria-label={node.id}>
          <NodeBody id={node.id} />
        </section>
      ))}
    </NodeEditingProvider>
  )
}

function show(initial: EditorSpec, problems?: ReadonlyMap<string, ChartProblem[]>) {
  const latest: { spec?: EditorSpec } = {}
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <MemoryRouter>
        <Bodies
          initial={initial}
          problems={problems}
          onSpec={(spec) => {
            latest.spec = spec
          }}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), latest }
}

const node = (id: string) => within(screen.getByRole('region', { name: id }))

const startOf = (frames: number, samples = frames) => [
  {
    type: 'start',
    node: 'runs',
    partial: true,
    sources: [{ id: 'runs', samples, frames }],
    total_samples: samples,
  },
  { type: 'done' },
]

describe('NodeBody', () => {
  it('shows how many frames a source provides on its output row', async () => {
    // 12 samples, of which 2 lack the metric and give no frame.
    mockApi({ '/ui/api/v1/charts/run': () => ndjson(startOf(10, 12)) })
    show({ format: 1, nodes: [{ id: 'runs', type: 'source', metric: 'load_time' }] })
    expect(await node('runs').findByText('10 frames')).toBeInTheDocument()
    expect(node('runs').getByText('Output')).toBeInTheDocument()
  })

  it('counts a source without the rest of the graph, which may be unfinished', async () => {
    const api = mockApi({ '/ui/api/v1/charts/run': () => ndjson(startOf(10)) })
    show({
      format: 1,
      nodes: [
        { id: 'runs', type: 'source', metric: 'load_time', position: { x: 0, y: 0 } },
        { id: 'chart', type: 'table', input: 'runs' },
      ],
    })
    expect(await node('runs').findByText('10 frames')).toBeInTheDocument()
    const [request] = api.requests('/ui/api/v1/charts/run')
    expect(request).toBeDefined()
  })

  it('says one frame in the singular and no metric without one', async () => {
    mockApi({ '/ui/api/v1/charts/run': () => ndjson(startOf(1)) })
    show({
      format: 1,
      nodes: [
        { id: 'runs', type: 'source', metric: 'load_time' },
        { id: 'empty', type: 'source', metric: '' },
      ],
    })
    expect(await node('runs').findByText('1 frame')).toBeInTheDocument()
    expect(node('empty').getByText('No metric')).toBeInTheDocument()
  })

  it('edits required settings in the node', async () => {
    const { user, latest } = show({
      format: 1,
      nodes: [
        { id: 'runs', type: 'source', metric: 'load_time' },
        { id: 'chart', type: 'line', input: 'runs', x: 'x', y: '' },
      ],
    })
    const chart = node('chart')
    expect(chart.getByText('runs')).toBeInTheDocument()
    await user.type(chart.getByRole('combobox', { name: 'y' }), 'y')
    expect(latest.spec?.nodes[1]).toMatchObject({ x: 'x', y: 'y' })
  })

  it('keeps optional settings in sections, closed until they hold a value', async () => {
    const { user, latest } = show({
      format: 1,
      nodes: [{ id: 'runs', type: 'source', metric: 'load_time', filter: { latest_runs: 10 } }],
    })
    const runs = node('runs')
    expect(runs.getByRole('button', { name: /^Runs/ })).toHaveAttribute('aria-expanded', 'true')
    const units = runs.getByRole('button', { name: /^Units/ })
    expect(units).toHaveAttribute('aria-expanded', 'false')
    expect(runs.queryByRole('textbox', { name: 'Unit' })).not.toBeInTheDocument()

    await user.click(units)
    await user.type(runs.getByRole('textbox', { name: 'Unit' }), 's')
    expect(latest.spec?.nodes[0]).toMatchObject({ unit: 's' })
    // The section stays open and counts its values.
    expect(units).toHaveAttribute('aria-expanded', 'true')
    expect(units).toHaveTextContent('1')
  })

  it('opens a section with a problem', () => {
    show(
      { format: 1, nodes: [{ id: 'runs', type: 'source', metric: 'load_time' }] },
      new Map([['runs', [{ node: 'runs', setting: 'x_unit', message: 'Unknown unit.' }]]]),
    )
    const runs = node('runs')
    expect(runs.getByRole('button', { name: /^Units/ })).toHaveAttribute('aria-expanded', 'true')
    expect(runs.getByText('Unknown unit.')).toBeInTheDocument()
  })

  it('summarizes a list and edits it in a dialog', async () => {
    const { user, latest } = show({
      format: 1,
      nodes: [
        { id: 'runs', type: 'source', metric: 'load_time' },
        { id: 'keep', type: 'filter', input: 'runs', conditions: [{ attribute: 'x', op: '<', value: 5 }] },
      ],
    })
    const summary = node('keep').getByRole('button', { name: /Conditions/ })
    expect(summary).toHaveTextContent('x < 5')
    await user.click(summary)
    const dialog = screen.getByRole('dialog', { name: 'Conditions of keep' })
    // The field of the form, with its link to the help.
    expect(within(dialog).getByRole('link', { name: 'Help: Conditions' })).toHaveAttribute(
      'href',
      '/help/charts/nodes/filter#conditions',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Add condition' }))
    expect(latest.spec?.nodes[1]?.conditions).toHaveLength(2)
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a setting bound to a variable as the variable', () => {
    show({
      format: 1,
      variables: [{ name: 'm', type: 'metric' }],
      nodes: [{ id: 'runs', type: 'source', metric: { var: 'm' } }],
    })
    expect(node('runs').getByRole('button', { name: /Metric/ })).toHaveTextContent('$m')
  })

  it('offers a variable for a simple setting when one fits', async () => {
    const { user } = show({
      format: 1,
      variables: [{ name: 'n', type: 'number' }],
      nodes: [{ id: 'last', type: 'select_latest', runs: 3 }],
    })
    const last = node('last')
    expect(last.getByRole('textbox', { name: 'Runs' })).toHaveValue('3')
    await user.click(last.getByRole('button', { name: 'Use a variable for Runs' }))
    const dialog = screen.getByRole('dialog', { name: 'Runs of last' })
    expect(within(dialog).getByRole('link', { name: 'Help: Runs' })).toHaveAttribute(
      'href',
      '/help/charts/nodes/select-latest#runs',
    )
  })

  it('names the inputs of a match', () => {
    show({
      format: 1,
      nodes: [
        { id: 'one', type: 'source', metric: 'load_time' },
        { id: 'two', type: 'source', metric: 'load_time' },
        { id: 'pair', type: 'match', inputs: { a: 'one', b: 'two' } },
      ],
    })
    const pair = node('pair')
    expect(pair.getByText('a')).toBeInTheDocument()
    expect(pair.getByText('two')).toBeInTheDocument()
    expect(pair.getByText('New input')).toBeInTheDocument()
  })

  it('disconnects an input', async () => {
    const { user, latest } = show({
      format: 1,
      nodes: [
        { id: 'runs', type: 'source', metric: 'load_time' },
        { id: 'chart', type: 'line', input: 'runs', x: 'x', y: 'y' },
      ],
    })
    expect(node('runs').queryByRole('button', { name: /^Disconnect/ })).not.toBeInTheDocument()
    await user.click(node('chart').getByRole('button', { name: 'Disconnect the input of chart' }))
    expect(latest.spec?.nodes[1]).not.toHaveProperty('input')
    expect(node('chart').getByText('None')).toBeInTheDocument()
    expect(node('chart').queryByRole('button', { name: /^Disconnect/ })).not.toBeInTheDocument()
  })

  it('disconnects an input of a match, which removes an extra one', async () => {
    const { user, latest } = show({
      format: 1,
      nodes: [
        { id: 'one', type: 'source', metric: 'load_time' },
        { id: 'two', type: 'source', metric: 'load_time' },
        { id: 'pair', type: 'match', inputs: { a: 'one', b: 'two' } },
      ],
    })
    const pair = node('pair')
    await user.click(pair.getByRole('button', { name: 'Disconnect input b of pair' }))
    expect(latest.spec?.nodes[2]?.inputs).toEqual({ a: 'one' })
    expect(pair.queryByText('b')).not.toBeInTheDocument()
    await user.click(pair.getByRole('button', { name: 'Disconnect input a of pair' }))
    expect(latest.spec?.nodes[2]?.inputs).toEqual({})
    // The row of a stays: it is where the frames that get partners connect.
    expect(pair.getByText('a')).toBeInTheDocument()
  })
})
