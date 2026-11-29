import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { chartRunEvents, mockApi, ndjson, problem } from '../test/api'
import { chart, created, dashboard, summary, trendTree } from '../test/charts'
import { enterText } from '../test/input'
import { currentQuery, renderApp } from '../test/render'

const path = '/ui/api/v1/dashboards/5'
const load = chart(1, 'Load time')
const fps = chart(2, 'Frame rate')

const nightly = dashboard(5, 'Nightly', {
  revision: 3,
  variables: [{ name: 'branch', type: 'text', default: 'main' }],
  placements: [
    { chart: { id: 2 }, layout: { x: 6, y: 0, w: 6, h: 4 }, variables: { branch: 'release' } },
    { chart: { id: 1 }, layout: { x: 0, y: 0, w: 6, h: 4 } },
  ],
  charts: [
    { id: 1, title: 'Load time' },
    { id: 2, title: 'Frame rate' },
  ],
})

/** Answers the runs of both charts and keeps their bodies by chart. */
function charts() {
  const bodies: Record<number, unknown[]> = { 1: [], 2: [] }
  const run = (id: number) => async (_: URL, request: Request) => {
    bodies[id]!.push(await request.json())
    return ndjson(chartRunEvents(trendTree))
  }
  return {
    bodies,
    handlers: {
      '/ui/api/v1/charts': () => [summary(load), summary(fps)],
      '/ui/api/v1/charts/1': () => load,
      '/ui/api/v1/charts/2': () => fps,
      '/ui/api/v1/charts/1/run': run(1),
      '/ui/api/v1/charts/2/run': run(2),
    },
  }
}

describe('DashboardsPage', () => {
  it('lists the dashboards and creates one, then opens it for editing', async () => {
    const posted: unknown[] = []
    mockApi({
      '/ui/api/v1/dashboards': async (_, request) => {
        if (request.method !== 'POST') return [summary(nightly)]
        posted.push(await request.json())
        return created(dashboard(6, 'Weekly'))
      },
      '/ui/api/v1/dashboards/6': () => dashboard(6, 'Weekly'),
      '/ui/api/v1/charts': () => [],
    })
    const user = userEvent.setup()
    const router = renderApp('/dashboards')
    const table = await screen.findByRole('table', { name: 'Dashboards' })
    expect(within(table).getByRole('link', { name: 'Nightly' })).toHaveAttribute(
      'href',
      '/dashboards/5',
    )
    await user.click(screen.getByRole('button', { name: 'New dashboard' }))
    const dialog = screen.getByRole('dialog', { name: 'New dashboard' })
    await enterText(user, within(dialog).getByLabelText(/^Title/), 'Weekly')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboards/6'))
    expect(currentQuery(router)).toBe('edit=1')
    expect(posted).toEqual([{ title: 'Weekly', description: '' }])
    expect(await screen.findByRole('heading', { name: 'Edit Weekly' })).toBeInTheDocument()
  })

  it('deletes a dashboard after asking', async () => {
    let deleted = false
    mockApi({
      '/ui/api/v1/dashboards': () => (deleted ? [] : [summary(nightly)]),
      [path]: (_, request) => {
        if (request.method === 'DELETE') {
          deleted = true
          return new Response(null, { status: 204 })
        }
        return nightly
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboards')
    await user.click(await screen.findByRole('button', { name: 'Delete Nightly' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete Nightly?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/There are no dashboards yet/)).toBeInTheDocument()
  })
})

describe('DashboardPage', () => {
  it('runs each chart with the values the dashboard passes to it', async () => {
    const c = charts()
    mockApi({ [path]: () => nightly, ...c.handlers })
    renderApp('/dashboards/5?v.branch=dev')
    expect(await screen.findByRole('heading', { name: 'Nightly' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByTestId('chart')).toHaveLength(2))
    // Load time gets the dashboard's value; Frame rate its own literal.
    expect(c.bodies[1]).toEqual([{ variables: { branch: 'dev' } }])
    expect(c.bodies[2]).toEqual([{ variables: { branch: 'release' } }])
    // Reading order: Load time sits left of Frame rate.
    const cells = screen.getAllByTestId('grid-cell')
    expect(within(cells[0]!).getByRole('link', { name: 'Load time' })).toHaveAttribute(
      'href',
      '/charts/1?v.branch=dev',
    )
    expect(within(cells[1]!).getByRole('link', { name: 'Frame rate' })).toHaveAttribute(
      'href',
      '/charts/2?v.branch=release',
    )
  })

  it('says which placed chart no longer exists', async () => {
    mockApi({
      [path]: () =>
        dashboard(5, 'Nightly', {
          placements: [{ chart: { id: 9 }, layout: { x: 0, y: 0, w: 6, h: 4 } }],
          problems: [{ setting: 'placements[0].chart', message: 'chart 9 does not exist' }],
        }),
      '/ui/api/v1/charts/9': () => problem(404, 'not_found', 'no chart 9'),
    })
    renderApp('/dashboards/5')
    expect(
      await screen.findByText('Chart 9 no longer exists. Remove it from the dashboard.'),
    ).toBeInTheDocument()
    expect(screen.getByText('chart 9 does not exist')).toBeInTheDocument()
  })

  it('edits the placements and saves them with the revision they are based on', async () => {
    const c = charts()
    const saved: unknown[] = []
    mockApi({
      // After the save, the dashboard has a new revision.
      [path]: async (_, request) => {
        if (request.method !== 'PUT') {
          return saved.length > 0 ? { ...nightly, revision: 4 } : nightly
        }
        saved.push(await request.json())
        return { ...nightly, revision: 4 }
      },
      ...c.handlers,
    })
    const user = userEvent.setup()
    const router = renderApp('/dashboards/5?v.branch=dev')
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    expect(currentQuery(router)).toBe('v.branch=dev&edit=1')
    await screen.findByRole('heading', { name: 'Edit Nightly' })

    // Remove Frame rate, add it again, and place it below with the fields.
    await user.click(
      await screen.findByRole('button', { name: 'Remove Frame rate from the dashboard' }),
    )
    await user.click(screen.getByRole('combobox', { name: 'Chart to add' }))
    await user.click(await screen.findByRole('option', { name: 'Frame rate' }))
    await user.click(screen.getByRole('button', { name: 'Add' }))
    const panel = screen.getByRole('complementary', { name: 'Settings of Frame rate' })
    const row = within(panel).getByLabelText('Row')
    await user.clear(row)
    await user.type(row, '4')

    // Give its branch a fixed value.
    await user.click(within(panel).getByRole('combobox', { name: 'Value of branch' }))
    await user.click(await screen.findByRole('option', { name: 'A fixed value' }))
    const value = within(panel).getByLabelText(/^branch/)
    await user.clear(value)
    await enterText(user, value, 'beta')

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]).toEqual({
      based_on: 3,
      title: 'Nightly',
      description: '',
      variables: [{ name: 'branch', type: 'text', default: 'main' }],
      placements: [
        { chart: { id: 1 }, layout: { x: 0, y: 0, w: 6, h: 4 } },
        {
          chart: { id: 2 },
          layout: { x: 6, y: 4, w: 6, h: 5 },
          variables: { branch: 'beta' },
        },
      ],
    })
    await waitFor(() => expect(currentQuery(router)).toBe('v.branch=dev'))
    expect(await screen.findByRole('heading', { name: 'Nightly' })).toBeInTheDocument()
  })

  it('says when someone else saved the dashboard meanwhile', async () => {
    const c = charts()
    mockApi({
      [path]: (_, request) =>
        request.method === 'PUT'
          ? problem(409, 'dashboard_changed', 'dashboard 5 was changed')
          : nightly,
      ...c.handlers,
    })
    const user = userEvent.setup()
    renderApp('/dashboards/5?edit=1')
    await screen.findByRole('heading', { name: 'Edit Nightly' })
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(
      await screen.findByText(/Someone else saved this dashboard in the meantime/),
    ).toBeInTheDocument()
  })

  it('checks the names of the variables before saving', async () => {
    const c = charts()
    const saved: unknown[] = []
    mockApi({
      [path]: async (_, request) => {
        if (request.method === 'PUT') saved.push(await request.json())
        return nightly
      },
      ...c.handlers,
    })
    const user = userEvent.setup()
    renderApp('/dashboards/5?edit=1')
    await user.click(await screen.findByRole('button', { name: 'Add variable' }))
    const names = screen.getAllByLabelText(/^Name/)
    await enterText(user, names[1]!, 'my var')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(
      await screen.findByText('Use letters, digits, _ and - only.'),
    ).toBeInTheDocument()
    expect(saved).toHaveLength(0)
  })
})
