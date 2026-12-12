import { screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { chartRunEvents, mockApi, ndjson, problem } from '../../test/api'
import { chart, created, trendSpec, trendTree } from '../../test/charts'
import { enterText } from '../../test/input'
import { previewRun } from '../../test/preview'
import { renderApp } from '../../test/render'

const list = '/ui/api/v1/charts'
const validate = '/ui/api/v1/charts/validate'
const preview = '/ui/api/v1/charts/run'
const path = '/ui/api/v1/charts/1'
const load = chart(1, 'Load time', { revision: 2, description: 'Nightly trend' })

type Spec = { nodes: { id: string; type: string }[] }

/**
 * Well-formed with one visualization and previewable without one, as the
 * server says.
 */
const validation = (spec: Spec, problems: unknown[] = []) => {
  const visualizations = spec.nodes.filter((n) =>
    ['line', 'table', 'scatter', 'bar', 'box', 'heatmap', 'value'].includes(n.type),
  ).length
  const wellFormed = visualizations === 1
  return {
    well_formed: wellFormed,
    previewable: visualizations <= 1,
    valid: wellFormed && problems.length === 0,
    problems: wellFormed
      ? problems
      : [{ setting: 'nodes', message: 'a chart needs a visualization' }, ...problems],
    nodes: {},
  }
}

const validates = (problems: unknown[] = []) => async (_: URL, request: Request) =>
  validation(((await request.json()) as { spec: Spec }).spec, problems)

/** Presses a button with the keyboard only. */
async function pressWithKeys(user: UserEvent, button: HTMLElement) {
  button.focus()
  await user.keyboard('{Enter}')
}

/** Types into a field with the keyboard only. */
async function typeWithKeys(user: UserEvent, field: HTMLElement, text: string) {
  field.focus()
  await user.paste(text)
}

describe('chart editor', () => {
  it('builds a chart from an empty graph, previews and saves it with the keyboard alone', async () => {
    const posted: unknown[] = []
    const previews: Record<string, unknown>[] = []
    mockApi({
      [list]: async (_, request) => {
        if (request.method !== 'POST') return []
        posted.push(await request.json())
        return created(chart(9, 'Mine'))
      },
      [validate]: validates(),
      [preview]: async (_, request) => {
        previews.push((await request.json()) as Record<string, unknown>)
        return ndjson(chartRunEvents(trendTree))
      },
      '/ui/api/v1/charts/9': () => chart(9, 'Mine'),
      '/ui/api/v1/charts/9/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const user = userEvent.setup()
    const router = renderApp('/charts/new')
    expect(await screen.findByRole('heading', { name: 'New chart', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('The graph is empty. Add a source to start.')).toBeInTheDocument()

    await typeWithKeys(user, screen.getByLabelText(/^Title/), 'Mine')
    await pressWithKeys(user, screen.getByRole('button', { name: 'Add Source' }))
    await typeWithKeys(user, await screen.findByLabelText('Metric'), 'load_time')
    await pressWithKeys(user, screen.getByRole('button', { name: 'Add Table' }))
    const columns = await screen.findByRole('combobox', { name: 'Add to Columns' })
    await typeWithKeys(user, columns, 'y')
    await user.keyboard('{Enter}')
    expect(screen.getByText('source → table')).toBeInTheDocument()

    // The preview runs the selected node on all runs.
    await waitFor(() => expect(previews.at(-1)).toMatchObject({ until: 'table', variables: {} }))
    expect(previews.every((p) => !('preview' in p))).toBe(true)

    const save = screen.getByRole('button', { name: 'Save' })
    await waitFor(() => expect(save).toBeEnabled())
    save.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(router.state.location.pathname).toBe('/charts/9'))
    expect(posted[0]).toMatchObject({
      title: 'Mine',
      description: '',
      spec: {
        format: 1,
        nodes: [
          { id: 'source', type: 'source', metric: 'load_time', position: { x: 0, y: 0 } },
          { id: 'table', type: 'table', input: 'source', columns: ['y'], position: { x: 420, y: 0 } },
        ],
      },
    })
  })

  it('shows problems at their node and setting and does not preview below them', async () => {
    let previewed = false
    mockApi({
      [path]: () => load,
      [validate]: validates([
        { node: 'runs', setting: 'metric', message: 'there is no metric "nope"', start: 0, end: 4 },
      ]),
      [preview]: () => {
        previewed = true
        return ndjson(chartRunEvents(trendTree))
      },
    })
    const user = userEvent.setup()
    renderApp('/charts/1/edit')
    expect(await screen.findByRole('heading', { name: 'Edit Load time' })).toBeInTheDocument()
    expect(await screen.findByText('1 problem: the chart can be saved but not run.')).toBeInTheDocument()
    const nodes = screen.getByRole('region', { name: 'Nodes' })
    expect(within(nodes).getByRole('button', { name: /runs.*1 problem/ })).toBeInTheDocument()

    await user.click(within(nodes).getByRole('button', { name: /^stats/ }))
    expect(
      await screen.findByText('Fix the problems of stats and of the nodes it reads to preview it.'),
    ).toBeInTheDocument()
    await user.click(within(nodes).getByRole('button', { name: /^runs/ }))
    expect(screen.getByLabelText('Metric')).toHaveAccessibleDescription(/there is no metric "nope"/)
    expect(previewed).toBe(false)
  })

  it('previews with the value an input shows for a variable without a default', async () => {
    const previews: Record<string, unknown>[] = []
    const spec = {
      ...trendSpec,
      variables: [{ name: 'warmup', type: 'boolean' }],
      nodes: trendSpec.nodes.map((n) =>
        n.id === 'runs' ? { ...n, include_warmup: { var: 'warmup' } } : n,
      ),
    }
    mockApi({
      [path]: () => chart(1, 'Load time', { revision: 2, spec }),
      [validate]: validates(),
      [preview]: previewRun(trendTree, previews),
    })
    const user = userEvent.setup()
    renderApp('/charts/1/edit')
    const nodes = await screen.findByRole('region', { name: 'Nodes' })
    await user.click(within(nodes).getByRole('button', { name: /^stats/ }))
    // The box is unchecked: false, and the preview runs with it.
    expect(screen.getByRole('checkbox', { name: 'warmup' })).not.toBeChecked()
    await waitFor(() => expect(previews.length).toBeGreaterThan(0))
    expect(previews[0]).toMatchObject({ until: 'stats', variables: { warmup: false }, view: { path: [] } })
  })

  it('saves a change based on the revision it started from', async () => {
    const puts: unknown[] = []
    mockApi({
      [path]: async (_, request) => {
        if (request.method !== 'PUT') return load
        puts.push(await request.json())
        return chart(1, 'Load time 2', { revision: 3 })
      },
      [validate]: validates(),
      '/ui/api/v1/charts/1/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const user = userEvent.setup()
    const router = renderApp('/charts/1/edit')
    await enterText(user, await screen.findByLabelText(/^Title/), ' 2')
    const save = screen.getByRole('button', { name: 'Save' })
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    await waitFor(() => expect(router.state.location.pathname).toBe('/charts/1'))
    expect(puts).toEqual([
      expect.objectContaining({ based_on: 2, title: 'Load time 2', description: 'Nightly trend' }),
    ])
  })

  it('keeps the work after a save that someone else got ahead of', async () => {
    const posted: unknown[] = []
    mockApi({
      [path]: (_, request) =>
        request.method === 'PUT' ? problem(409, 'chart_changed', 'chart 1 was changed') : load,
      [list]: async (_, request) => {
        posted.push(await request.json())
        return created(chart(5, 'Copy of Load time 2'))
      },
      [validate]: validates(),
      '/ui/api/v1/charts/5': () => chart(5, 'Copy of Load time 2'),
      '/ui/api/v1/charts/5/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const user = userEvent.setup()
    const router = renderApp('/charts/1/edit')
    await enterText(user, await screen.findByLabelText(/^Title/), ' 2')
    const save = screen.getByRole('button', { name: 'Save' })
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    expect(
      await screen.findByText('Someone else saved this chart in the meantime'),
    ).toBeInTheDocument()
    // The work is still in the editor.
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Load time 2')
    await user.click(screen.getByRole('button', { name: 'Save as a new chart' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/charts/5'))
    expect(posted[0]).toMatchObject({ title: 'Copy of Load time 2', description: 'Nightly trend' })
  })

  it('does not save a chart that was not changed', async () => {
    let puts = 0
    mockApi({
      [path]: (_, request) => {
        if (request.method === 'PUT') puts++
        return load
      },
      [validate]: validates(),
      '/ui/api/v1/charts/1/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const user = userEvent.setup()
    const router = renderApp('/charts/1/edit')
    await user.type(await screen.findByLabelText(/^Title/), ' ')
    const save = screen.getByRole('button', { name: 'Save' })
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    await waitFor(() => expect(router.state.location.pathname).toBe('/charts/1'))
    expect(puts).toBe(0)
  })

  it('does not save a graph without a visualization, and says why, but previews it', async () => {
    const previews: Record<string, unknown>[] = []
    mockApi({
      [validate]: validates(),
      [preview]: previewRun(trendTree, previews),
    })
    const user = userEvent.setup()
    renderApp('/charts/new')
    await enterText(user, await screen.findByLabelText(/^Title/), 'Broken')
    await user.click(screen.getByRole('button', { name: 'Add Source' }))
    expect(
      await screen.findByText('The graph cannot be saved until it is complete: see the problems.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    // The source is previewed all the same.
    await waitFor(() => expect(previews.length).toBeGreaterThan(0))
    expect(previews[0]).toMatchObject({ until: 'source', view: { path: [] } })
    expect(previews[0]).not.toHaveProperty('preview')
    expect(await screen.findByRole('tree', { name: 'Groups and frames the node produces' })).toBeInTheDocument()
    expect(screen.queryByText(/A preview needs/)).not.toBeInTheDocument()
  })

  it('leads Save to the title field when the chart has none', async () => {
    let posted = 0
    mockApi({
      [validate]: validates(),
      [preview]: previewRun(trendTree),
      [list]: (_, request) => {
        if (request.method === 'POST') posted++
        return []
      },
    })
    const user = userEvent.setup()
    renderApp('/charts/new')
    await user.click(await screen.findByRole('button', { name: 'Add Source' }))
    await user.click(screen.getByRole('button', { name: 'Add Table' }))
    // A node is selected, so the title is on the hidden Chart tab.
    expect(await screen.findByRole('tab', { name: 'Node', selected: true })).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Title/)).not.toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Save' })
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    const title = await screen.findByLabelText(/^Title/)
    await waitFor(() => expect(title).toHaveFocus())
    expect(title).toHaveAccessibleDescription('Enter a title: a chart is saved under its title.')
    expect(posted).toBe(0)
    // The note next to Save leads there too.
    await user.click(screen.getByRole('tab', { name: 'Node' }))
    await user.click(screen.getByRole('button', { name: 'Give the chart a title to save it.' }))
    await waitFor(() => expect(screen.getByLabelText(/^Title/)).toHaveFocus())
  })

  it('asks before leaving with changes', async () => {
    mockApi({ [validate]: validates() })
    const user = userEvent.setup()
    const router = renderApp('/charts/new')
    await enterText(user, await screen.findByLabelText(/^Title/), 'Mine')

    void router.navigate('/runs')
    const confirm = await screen.findByRole('dialog', { name: 'Discard your changes?' })
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(router.state.location.pathname).toBe('/charts/new')

    void router.navigate('/runs')
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Discard your changes?' })).getByRole(
        'button',
        { name: 'Discard' },
      ),
    )
    await waitFor(() => expect(router.state.location.pathname).toBe('/runs'))
  })

  it('duplicates a chart with its graph, placing its nodes', async () => {
    const posted: unknown[] = []
    mockApi({
      [path]: () => load,
      [list]: async (_, request) => {
        posted.push(await request.json())
        return created(chart(3, 'Copy of Load time'))
      },
      [validate]: validates(),
      '/ui/api/v1/charts/3': () => chart(3, 'Copy of Load time'),
      '/ui/api/v1/charts/3/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const user = userEvent.setup()
    renderApp('/charts/new?from=1')
    expect(await screen.findByLabelText(/^Title/)).toHaveValue('Copy of Load time')
    const save = screen.getByRole('button', { name: 'Save' })
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    await waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toEqual({
      title: 'Copy of Load time',
      description: 'Nightly trend',
      spec: {
        ...trendSpec,
        nodes: trendSpec.nodes.map((n, i) => ({ ...n, position: { x: i * 420, y: 0 } })),
      },
    })
  })

  it('takes a spec edited as JSON', async () => {
    mockApi({ [validate]: validates() })
    const user = userEvent.setup()
    renderApp('/charts/new')
    await user.click(await screen.findByRole('button', { name: 'Edit as JSON' }))
    const dialog = screen.getByRole('dialog', { name: 'Spec as JSON' })
    const text = within(dialog).getByLabelText(/^Spec/)
    await user.clear(text)
    await enterText(user, text, JSON.stringify(trendSpec))
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }))
    const nodes = screen.getByRole('region', { name: 'Nodes' })
    expect(within(nodes).getByRole('button', { name: /^stats/ })).toBeInTheDocument()
    expect(screen.getByText('runs → stats')).toBeInTheDocument()
  })

  it('links to its help in a new tab', async () => {
    mockApi({ [validate]: validates() })
    renderApp('/charts/new')
    // A new tab, so that the work in the editor stays.
    const help = await screen.findByRole('link', { name: 'Help: Chart editor' })
    expect(help).toHaveAttribute('href', '/help/charts/editor')
    expect(help).toHaveAttribute('target', '_blank')
  })

  it('refuses JSON that is not a chart', async () => {
    mockApi({ [validate]: validates() })
    const user = userEvent.setup()
    renderApp('/charts/new')
    await user.click(await screen.findByRole('button', { name: 'Edit as JSON' }))
    const dialog = screen.getByRole('dialog', { name: 'Spec as JSON' })
    // The format is in the chart spec, opened in a new tab to keep the text.
    const help = within(dialog).getByRole('link', { name: 'Help: Chart spec' })
    expect(help).toHaveAttribute('href', '/help/rest-api/chart-spec')
    expect(help).toHaveAttribute('target', '_blank')
    const text = within(dialog).getByLabelText(/^Spec/)
    await user.clear(text)
    await enterText(user, text, '{"nodes": [{"id": "a", "type": "nope"}]}')
    expect(within(dialog).getByText(/This is not a chart/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Apply' })).toBeDisabled()
    // Two nodes of one id could not be told apart in the forms.
    await user.clear(text)
    await enterText(
      user,
      text,
      '{"nodes": [{"id": "a", "type": "source"}, {"id": "a", "type": "source"}]}',
    )
    expect(within(dialog).getByText(/Two nodes have the id a/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Apply' })).toBeDisabled()
  })

  it('sends a built-in chart to its page instead of editing it', async () => {
    mockApi({
      '/ui/api/v1/charts/trends': () => ({ ...chart(0, 'Trends'), id: undefined, builtin: 'trends', revision: undefined }),
      '/ui/api/v1/charts/trends/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const router = renderApp('/charts/trends/edit')
    await waitFor(() => expect(router.state.location.pathname).toBe('/trends'))
  })

  it('finds node types, shows a selected node in the Node tab and hides the preview', async () => {
    mockApi({ [path]: () => load, [validate]: validates() })
    const user = userEvent.setup()
    renderApp('/charts/1/edit')
    expect(await screen.findByRole('tab', { name: 'Chart', selected: true })).toBeInTheDocument()

    await enterText(user, screen.getByRole('searchbox', { name: 'Find a node' }), 'sca')
    expect(screen.getByRole('button', { name: 'Add Scatter plot' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add Table' })).not.toBeInTheDocument()
    const nodes = screen.getByRole('region', { name: 'Nodes' })
    expect(within(nodes).getByText('No node of the chart matches.')).toBeInTheDocument()
    await user.clear(screen.getByRole('searchbox', { name: 'Find a node' }))

    await user.click(within(nodes).getByRole('button', { name: /^stats/ }))
    expect(screen.getByRole('tab', { name: 'Node', selected: true })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Reduce stats' })).toBeInTheDocument()

    const hide = screen.getByRole('button', { name: 'Hide the preview' })
    expect(hide).toHaveAttribute('aria-expanded', 'true')
    await user.click(hide)
    expect(screen.getByRole('button', { name: 'Show the preview' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('separator', { name: 'Resize the preview' })).not.toBeInTheDocument()
  })

  it('collapses the settings to a rail of icons and opens a tab from it', async () => {
    mockApi({ [path]: () => load, [validate]: validates() })
    const user = userEvent.setup()
    renderApp('/charts/1/edit')
    expect(await screen.findByRole('tab', { name: 'Chart', selected: true })).toBeInTheDocument()

    const collapse = screen.getByRole('button', { name: 'Collapse settings' })
    expect(collapse).toHaveAttribute('aria-expanded', 'true')
    await user.click(collapse)
    expect(screen.queryByRole('tab', { name: 'Chart' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Expand settings' })).toHaveAttribute('aria-expanded', 'false')

    // An icon of the rail opens the settings on its tab.
    await user.click(screen.getByRole('button', { name: 'Open Variables' }))
    expect(await screen.findByRole('tab', { name: /^Variables/, selected: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Collapse settings' })).toBeInTheDocument()

    // Save leads to the title, which opens the settings again.
    await user.click(screen.getByRole('button', { name: 'Collapse settings' }))
    await user.click(screen.getByRole('button', { name: 'Expand settings' }))
    expect(screen.getByRole('tab', { name: /^Variables/, selected: true })).toBeInTheDocument()
  })
})
