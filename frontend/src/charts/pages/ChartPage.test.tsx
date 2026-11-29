import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { chartRunEvents, mockApi, ndjson, problem } from '../../test/api'
import { chart, trendSpec, trendTree } from '../../test/charts'
import { enterText } from '../../test/input'
import { currentQuery, renderApp } from '../../test/render'

const path = '/ui/api/v1/charts/1'
const run = '/ui/api/v1/charts/1/run'
const load = chart(1, 'Load time', { revision: 2 })

/** Answers runs with the trend and keeps their bodies. */
function runs() {
  const bodies: Record<string, unknown>[] = []
  const handler = async (_: URL, request: Request) => {
    bodies.push((await request.json()) as Record<string, unknown>)
    return ndjson(chartRunEvents(trendTree))
  }
  return { bodies, handler }
}

describe('ChartPage', () => {
  it('runs the chart with the values in the URL', async () => {
    const r = runs()
    mockApi({ [path]: () => load, [run]: r.handler })
    renderApp('/charts/1?v.branch=dev')
    expect(await screen.findByRole('heading', { name: 'Load time' })).toBeInTheDocument()
    expect(await screen.findByTestId('chart')).toBeInTheDocument()
    expect(r.bodies[0]).toEqual({ variables: { branch: 'dev' } })
    expect(screen.getByLabelText(/^branch/)).toHaveValue('dev')
  })

  it('puts the values of the form into the URL and runs again', async () => {
    const r = runs()
    mockApi({ [path]: () => load, [run]: r.handler })
    const user = userEvent.setup()
    const router = renderApp('/charts/1')
    await screen.findByTestId('chart')
    expect(r.bodies[0]).toEqual({ variables: {} })

    const field = screen.getByLabelText(/^branch/)
    await user.clear(field)
    await enterText(user, field, 'release')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(currentQuery(router)).toBe('v.branch=release'))
    await waitFor(() => expect(r.bodies).toHaveLength(2))
    expect(r.bodies[1]).toEqual({ variables: { branch: 'release' } })

    // The default is left out of the URL.
    await user.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    await waitFor(() => expect(currentQuery(router)).toBe(''))
  })

  it('shows how far a run is while it runs', async () => {
    let finish = () => {}
    mockApi({
      [path]: () => load,
      [run]: () => {
        const encoder = new TextEncoder()
        const line = (event: unknown) => encoder.encode(`${JSON.stringify(event)}\n`)
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              line({ type: 'start', node: 'chart', partial: false, sources: [], total_samples: 4 }),
            )
            controller.enqueue(line({ type: 'progress', done: 2, total: 4 }))
            finish = () => {
              for (const event of chartRunEvents(trendTree, 4).slice(2)) {
                controller.enqueue(line(event))
              }
              controller.close()
            }
          },
        })
        return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } })
      },
    })
    renderApp('/charts/1')
    expect(await screen.findByText('Read 2 of 4 samples…')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Running the chart…' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    )
    finish()
    expect(await screen.findByTestId('chart')).toBeInTheDocument()
    expect(screen.queryByText('Read 2 of 4 samples…')).not.toBeInTheDocument()
  })

  it('keeps an empty value of the URL when another one is applied', async () => {
    const r = runs()
    const spec = {
      ...trendSpec,
      variables: [...trendSpec.variables, { name: 'tags', type: 'text', list: true }],
    }
    mockApi({ [path]: () => chart(1, 'Load time', { spec }), [run]: r.handler })
    const user = userEvent.setup()
    const router = renderApp('/charts/1?v.tags=')
    await screen.findByTestId('chart')
    expect(r.bodies[0]).toEqual({ variables: { tags: [] } })
    const field = screen.getByLabelText(/^branch/)
    await user.clear(field)
    await enterText(user, field, 'dev')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(currentQuery(router)).toBe('v.branch=dev&v.tags='))
  })

  it('does not run with an empty value the chart needs', async () => {
    const r = runs()
    const spec = { ...trendSpec, variables: [{ name: 'branch', type: 'text' }] }
    mockApi({ [path]: () => chart(1, 'Load time', { spec }), [run]: r.handler })
    const user = userEvent.setup()
    const router = renderApp('/charts/1')
    await user.click(await screen.findByRole('button', { name: 'Apply' }))
    expect(currentQuery(router)).toBe('')
    expect(screen.getByText('Enter a value for branch above and Apply to run the chart.')).toBeInTheDocument()
    expect(r.bodies).toHaveLength(0)
  })

  it('says why a chart cannot run and does not run it', async () => {
    const r = runs()
    mockApi({
      [path]: () =>
        chart(1, 'Load time', {
          valid: false,
          problems: [{ node: 'runs', setting: 'metric', message: 'unknown metric load_time' }],
        }),
      [run]: r.handler,
    })
    renderApp('/charts/1')
    expect(await screen.findByText('The chart cannot run')).toBeInTheDocument()
    expect(screen.getByText('unknown metric load_time')).toBeInTheDocument()
    expect(screen.getByText('runs · metric')).toBeInTheDocument()
    expect(r.bodies).toHaveLength(0)
  })

  it('asks for values the chart needs', async () => {
    const r = runs()
    const spec = { ...trendSpec, variables: [{ name: 'branch', type: 'text' }] }
    mockApi({ [path]: () => chart(1, 'Load time', { spec }), [run]: r.handler })
    renderApp('/charts/1')
    expect(
      await screen.findByText('Enter a value for branch above and Apply to run the chart.'),
    ).toBeInTheDocument()
    expect(r.bodies).toHaveLength(0)
  })

  it('reports values in the URL that do not fit', async () => {
    const spec = {
      ...trendSpec,
      variables: [{ name: 'n', type: 'number', default: 1 }],
    }
    mockApi({ [path]: () => chart(1, 'Load time', { spec }) })
    renderApp('/charts/1?v.n=many')
    expect(
      await screen.findByText(/These values in the URL do not fit their variable: n/),
    ).toBeInTheDocument()
  })

  it('shows the error of a failed run with its node', async () => {
    mockApi({
      [path]: () => load,
      [run]: () =>
        ndjson([
          { type: 'start', node: 'chart', partial: false, sources: [], total_samples: 3 },
          { type: 'error', code: 'chart_failed', detail: 'over the point budget', node: 'stats' },
        ]),
    })
    renderApp('/charts/1')
    expect(await screen.findByText('The chart run failed')).toBeInTheDocument()
    expect(screen.getByText('At node stats:')).toBeInTheDocument()
    expect(screen.getByText('over the point budget')).toBeInTheDocument()
  })

  it('shows why the server rejects a run', async () => {
    mockApi({
      [path]: () => load,
      [run]: () => problem(422, 'invalid_chart', 'node "runs", metric: unknown metric'),
    })
    renderApp('/charts/1')
    expect(await screen.findByText('The chart cannot run')).toBeInTheDocument()
    expect(screen.getByText('node "runs", metric: unknown metric')).toBeInTheDocument()
  })

  it('exports the data with the values of the page', async () => {
    const r = runs()
    const exported: unknown[] = []
    mockApi({
      [path]: () => load,
      [run]: async (url, request) => {
        const body = (await request.clone().json()) as { format?: string }
        if (!body.format) return r.handler(url, request)
        exported.push(body)
        return new Response('a,b\n', {
          headers: {
            'content-type': 'text/csv',
            'content-disposition': 'attachment; filename="track-record-chart.csv"',
          },
        })
      },
    })
    // jsdom has no object URLs and does not download.
    const { createObjectURL, revokeObjectURL } = URL
    URL.createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:chart')
    URL.revokeObjectURL = vi.fn<(url: string) => void>()
    onTestFinished(() => {
      URL.createObjectURL = createObjectURL
      URL.revokeObjectURL = revokeObjectURL
    })
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    const user = userEvent.setup()
    renderApp('/charts/1?v.branch=dev')
    await screen.findByTestId('chart')
    await user.click(screen.getByRole('button', { name: 'Export' }))
    const dialog = screen.getByRole('dialog', { name: 'Export the data of Load time' })
    await user.click(within(dialog).getByLabelText('Parquet'))
    await user.click(within(dialog).getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(exported).toEqual([{ variables: { branch: 'dev' }, format: 'parquet' }])
    click.mockRestore()
  })

  it('restores an old revision, and after a conflict bases the retry on the latest', async () => {
    const restored: unknown[] = []
    // Someone saved revision 3 before the first try.
    let latest = 2
    mockApi({
      [path]: () => chart(1, 'Load time', { revision: latest }),
      [run]: () => ndjson(chartRunEvents(trendTree)),
      '/ui/api/v1/charts/1/revisions': () => [
        { revision: 2, title: 'Load time', description: '', spec: trendSpec, created_at: '2026-11-21T08:00:00Z' },
        { revision: 1, title: 'Old title', description: 'first', spec: { format: 1, nodes: [] }, created_at: '2026-11-20T08:00:00Z' },
      ],
      '/ui/api/v1/charts/1/restore': async (_, request) => {
        const body = (await request.json()) as { based_on: number }
        restored.push(body)
        return body.based_on < 3
          ? problem(409, 'chart_changed', 'chart 1 was changed')
          : chart(1, 'Old title', { revision: 4 })
      },
    })
    const user = userEvent.setup()
    renderApp('/charts/1')
    await user.click(await screen.findByRole('button', { name: 'History' }))
    let dialog = screen.getByRole('dialog', { name: 'History of Load time' })
    await user.click(await within(dialog).findByRole('button', { name: /Revision 1/ }))
    expect(within(dialog).getByRole('heading', { name: 'Old title' })).toBeInTheDocument()

    latest = 3
    await user.click(within(dialog).getByRole('button', { name: 'Restore revision 1' }))
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }))
    expect(
      await within(dialog).findByText(/Someone else saved a new revision/),
    ).toBeInTheDocument()

    // As the message says: close the history and open it again.
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'History' }))
    dialog = screen.getByRole('dialog', { name: 'History of Load time' })
    await user.click(await within(dialog).findByRole('button', { name: /Revision 1/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Restore revision 1' }))
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(restored).toHaveLength(2))
    expect(restored).toEqual([
      { revision: 1, based_on: 2 },
      { revision: 1, based_on: 3 },
    ])
  })

  it('applies text typed into a list without Enter', async () => {
    const r = runs()
    const spec = { ...trendSpec, variables: [{ name: 'tags', type: 'text', list: true }] }
    mockApi({ [path]: () => chart(1, 'Load time', { spec }), [run]: r.handler })
    const user = userEvent.setup()
    const router = renderApp('/charts/1')
    await user.type(await screen.findByLabelText(/^tags/), 'nightly')
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(currentQuery(router)).toBe('v.tags=nightly'))
    await waitFor(() => expect(r.bodies).toEqual([{ variables: { tags: ['nightly'] } }]))
  })

  it('does not save a chart that was not changed', async () => {
    const r = runs()
    let puts = 0
    mockApi({
      [path]: (_, request) => {
        if (request.method === 'PUT') puts++
        return load
      },
      [run]: r.handler,
      '/ui/api/v1/charts/validate': () => ({
        well_formed: true,
        valid: true,
        problems: [],
        nodes: {},
      }),
    })
    const user = userEvent.setup()
    renderApp('/charts/1')
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit Load time' })
    await user.type(within(dialog).getByLabelText(/^Title/), ' ')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Edit Load time' })).not.toBeInTheDocument(),
    )
    expect(puts).toBe(0)
  })

  it('shows that a chart does not exist', async () => {
    mockApi({ [path]: () => problem(404, 'not_found', 'no chart 1') })
    renderApp('/charts/1')
    expect(
      await screen.findByText('There is no such chart. It may have been deleted.'),
    ).toBeInTheDocument()
  })
})
