import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { chartRunEvents, mockApi, ndjson, problem } from '../../test/api'
import { chart, created, summary, trendSpec, trendTree } from '../../test/charts'
import { enterText } from '../../test/input'
import { currentQuery, renderApp } from '../../test/render'

const list = '/ui/api/v1/charts'
const validate = '/ui/api/v1/charts/validate'
const load = chart(1, 'Load time', { description: 'Nightly trend' })
const fps = chart(2, 'Frame rate')

const valid = { well_formed: true, valid: true, problems: [], nodes: {} }

describe('ChartsPage', () => {
  it('lists the charts and filters them through the URL', async () => {
    mockApi({ [list]: () => [summary(load), summary(fps)] })
    const user = userEvent.setup()
    const router = renderApp('/charts')
    const table = await screen.findByRole('table', { name: 'Charts' })
    expect(within(table).getByRole('link', { name: 'Load time' })).toHaveAttribute(
      'href',
      '/charts/1',
    )
    expect(screen.getByText('2 charts')).toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Search charts' }), 'night')
    await waitFor(() => expect(currentQuery(router)).toBe('q=night'))
    expect(within(table).queryByText('Frame rate')).not.toBeInTheDocument()
  })

  it('creates a chart from its spec and opens it', async () => {
    const posted: unknown[] = []
    mockApi({
      [list]: async (_, request) => {
        if (request.method !== 'POST') return []
        posted.push(await request.json())
        return created(chart(9, 'Mine'))
      },
      [validate]: () => valid,
      '/ui/api/v1/charts/9': () => chart(9, 'Mine'),
      '/ui/api/v1/charts/9/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const user = userEvent.setup()
    const router = renderApp('/charts')
    await user.click(await screen.findByRole('button', { name: 'New chart' }))
    const dialog = screen.getByRole('dialog', { name: 'New chart' })
    await enterText(user, within(dialog).getByLabelText(/^Title/), 'Mine')
    expect(await within(dialog).findByText('The spec is valid.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/charts/9'))
    expect(posted[0]).toMatchObject({
      title: 'Mine',
      spec: { format: 1, nodes: [{ id: 'runs' }, { id: 'chart' }] },
    })
  })

  it('asks before the browser leaves the page with a typed spec', async () => {
    mockApi({ [list]: () => [], [validate]: () => valid })
    const user = userEvent.setup()
    const router = renderApp('/charts')
    await user.click(await screen.findByRole('button', { name: 'New chart' }))
    const dialog = screen.getByRole('dialog', { name: 'New chart' })
    await enterText(user, within(dialog).getByLabelText(/^Title/), 'Mine')

    void router.navigate('/runs')
    const confirm = await screen.findByRole('dialog', { name: 'Discard your changes?' })
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(router.state.location.pathname).toBe('/charts')

    void router.navigate('/runs')
    await user.click(
      within(
        await screen.findByRole('dialog', { name: 'Discard your changes?' }),
      ).getByRole('button', { name: 'Discard' }),
    )
    await waitFor(() => expect(router.state.location.pathname).toBe('/runs'))
  })

  it('does not save a spec that is not well-formed', async () => {
    mockApi({
      [list]: () => [],
      [validate]: () => ({
        well_formed: false,
        valid: false,
        problems: [{ message: 'the graph has no visualization' }],
        nodes: {},
      }),
    })
    const user = userEvent.setup()
    renderApp('/charts')
    await user.click(await screen.findByRole('button', { name: 'New chart' }))
    const dialog = screen.getByRole('dialog', { name: 'New chart' })
    await enterText(user, within(dialog).getByLabelText(/^Title/), 'Broken')
    expect(
      await within(dialog).findByText('the graph has no visualization'),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('duplicates a chart with its spec', async () => {
    const posted: unknown[] = []
    mockApi({
      [list]: async (_, request) => {
        if (request.method !== 'POST') return [summary(load)]
        posted.push(await request.json())
        return created(chart(3, 'Copy of Load time'))
      },
      '/ui/api/v1/charts/1': () => load,
      [validate]: () => valid,
      '/ui/api/v1/charts/3': () => chart(3, 'Copy of Load time'),
      '/ui/api/v1/charts/3/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const user = userEvent.setup()
    renderApp('/charts')
    await user.click(await screen.findByRole('button', { name: 'Duplicate Load time' }))
    const dialog = await screen.findByRole('dialog', { name: 'Duplicate Load time' })
    expect(within(dialog).getByLabelText(/^Title/)).toHaveValue('Copy of Load time')
    await within(dialog).findByText('The spec is valid.')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toEqual({
      title: 'Copy of Load time',
      description: 'Nightly trend',
      spec: trendSpec,
    })
  })

  it('says why a chart that a dashboard places cannot be deleted', async () => {
    mockApi({
      [list]: () => [summary(load)],
      '/ui/api/v1/charts/1': (_, request) =>
        request.method === 'DELETE'
          ? problem(409, 'chart_in_use', 'used by Nightly (4)')
          : load,
    })
    const user = userEvent.setup()
    renderApp('/charts')
    await user.click(await screen.findByRole('button', { name: 'Delete Load time' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete Load time?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(
      await within(dialog).findByText(/A dashboard places this chart.*used by Nightly \(4\)/),
    ).toBeInTheDocument()
  })
})
