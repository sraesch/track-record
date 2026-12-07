import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { chartRunEvents, mockApi, ndjson, problem } from '../test/api'
import {
  builtinChart,
  chart,
  dashboard,
  summary,
  trendSpec,
  trendTree,
} from '../test/charts'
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

describe('DashboardPage', () => {
  it('runs a built-in chart it places, with the values it passes', async () => {
    const bodies: unknown[] = []
    mockApi({
      '/ui/api/v1/dashboards/6': () =>
        dashboard(6, 'Trends board', {
          placements: [
            {
              chart: { builtin: 'trends' },
              layout: { x: 0, y: 0, w: 6, h: 4 },
              variables: { metric: 'load_time' },
            },
          ],
        }),
      '/ui/api/v1/charts/trends': () => builtinChart('trends'),
      '/ui/api/v1/charts/trends/run': async (_, request) => {
        bodies.push(await request.json())
        return ndjson(chartRunEvents(trendTree))
      },
    })
    renderApp('/dashboards/6')
    expect(await screen.findByTestId('chart')).toBeInTheDocument()
    expect(bodies).toEqual([{ variables: { metric: 'load_time' } }])
    const cell = screen.getAllByTestId('grid-cell')[0]!
    expect(within(cell).getByRole('link', { name: 'Trends' })).toHaveAttribute(
      'href',
      '/trends?v.metric=load_time',
    )
  })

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

  it('says which values a placed chart still needs and where they go', async () => {
    const needy = chart(1, 'Load time', {
      spec: {
        ...trendSpec,
        variables: [
          { name: 'branch', type: 'text' },
          { name: 'device', type: 'text' },
        ],
      },
    })
    mockApi({
      [path]: () =>
        dashboard(5, 'Nightly', {
          variables: [{ name: 'branch', type: 'text' }],
          placements: [{ chart: { id: 1 }, layout: { x: 0, y: 0, w: 6, h: 4 } }],
        }),
      '/ui/api/v1/charts/1': () => needy,
    })
    renderApp('/dashboards/5')
    expect(
      await screen.findByText('Enter a value for branch above and Apply to run the chart.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'The chart needs a value for device. Edit the dashboard to give it one, or add a dashboard variable of that name.',
      ),
    ).toBeInTheDocument()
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
    expect(await screen.findByRole('link', { name: 'Help: Dashboards' })).toHaveAttribute(
      'href',
      '/help/dashboards',
    )
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    expect(currentQuery(router)).toBe('v.branch=dev&edit=1')
    await screen.findByRole('heading', { name: 'Edit Nightly' })
    const help = screen.getByRole('link', { name: 'Help: Dashboards' })
    expect(help).toHaveAttribute('href', '/help/dashboards#edit-a-dashboard')
    expect(help).toHaveAttribute('target', '_blank')

    // Remove Frame rate, add it again, and move it with the fields: into
    // the first column, where Load time makes way for it, and taller.
    await user.click(
      await screen.findByRole('button', { name: 'Remove Frame rate from the dashboard' }),
    )
    await user.click(screen.getByRole('combobox', { name: 'Chart to add' }))
    await user.click(await screen.findByRole('option', { name: 'Frame rate' }))
    await user.click(screen.getByRole('button', { name: 'Add' }))
    const panel = screen.getByRole('complementary', { name: 'Settings of Frame rate' })
    const column = within(panel).getByLabelText('Column')
    await user.clear(column)
    await user.type(column, '0')
    await user.tab()
    expect(within(panel).getByLabelText('Row')).toHaveValue(0)
    const height = within(panel).getByLabelText('Height')
    await user.clear(height)
    await user.type(height, '8{Enter}')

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
        { chart: { id: 1 }, layout: { x: 0, y: 8, w: 6, h: 4 } },
        {
          chart: { id: 2 },
          layout: { x: 0, y: 0, w: 6, h: 8 },
          variables: { branch: 'beta' },
        },
      ],
    })
    await waitFor(() => expect(currentQuery(router)).toBe('v.branch=dev'))
    expect(await screen.findByRole('heading', { name: 'Nightly' })).toBeInTheDocument()
  })

  it('adds a built-in chart by its name', async () => {
    const c = charts()
    const saved: { placements: unknown[] }[] = []
    mockApi({
      [path]: async (_, request) => {
        if (request.method !== 'PUT') return nightly
        saved.push((await request.json()) as { placements: unknown[] })
        return { ...nightly, revision: 4 }
      },
      ...c.handlers,
      '/ui/api/v1/charts': () => [
        { builtin: 'trends', title: 'Trends', description: '' },
        { builtin: 'compare', title: 'Compare', description: '' },
        { builtin: 'future', title: 'Future', description: '' },
        summary(load),
        summary(fps),
      ],
      '/ui/api/v1/charts/trends': () => builtinChart('trends'),
      '/ui/api/v1/charts/trends/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const user = userEvent.setup()
    renderApp('/dashboards/5?edit=1')
    await user.click(await screen.findByRole('combobox', { name: 'Chart to add' }))
    // A built-in chart this app does not know is not offered.
    expect(screen.queryByRole('option', { name: 'Future' })).toBeNull()
    await user.click(await screen.findByRole('option', { name: 'Trends' }))
    // Only the picked option is selected.
    await user.click(screen.getByRole('combobox', { name: 'Chart to add' }))
    expect(await screen.findAllByRole('option', { selected: true })).toHaveLength(1)
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]!.placements.at(-1)).toMatchObject({ chart: { builtin: 'trends' } })
  })

  it('moves a chart above another with the Row field', async () => {
    const c = charts()
    const saved: { placements: unknown[] }[] = []
    mockApi({
      [path]: async (_, request) => {
        if (request.method === 'PUT') saved.push(await request.json())
        return dashboard(5, 'Stacked', {
          revision: 3,
          placements: [
            { chart: { id: 1 }, layout: { x: 0, y: 0, w: 6, h: 5 } },
            { chart: { id: 2 }, layout: { x: 0, y: 5, w: 6, h: 5 } },
          ],
        })
      },
      ...c.handlers,
    })
    const user = userEvent.setup()
    renderApp('/dashboards/5?edit=1')
    await user.click(
      await screen.findByRole('button', { name: 'Settings of Frame rate' }),
    )
    const panel = screen.getByRole('complementary', { name: 'Settings of Frame rate' })
    const row = within(panel).getByLabelText('Row')
    await user.clear(row)
    await user.type(row, '0{Enter}')
    expect(row).toHaveValue(0)
    const cells = screen.getAllByTestId('grid-cell')
    expect(within(cells[0]!).getByText('Frame rate')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]!.placements).toEqual([
      { chart: { id: 1 }, layout: { x: 0, y: 5, w: 6, h: 5 } },
      { chart: { id: 2 }, layout: { x: 0, y: 0, w: 6, h: 5 } },
    ])
  })

  it('moves a chart below another with the Row field', async () => {
    const c = charts()
    const saved: { placements: unknown[] }[] = []
    mockApi({
      [path]: async (_, request) => {
        if (request.method === 'PUT') saved.push(await request.json())
        return dashboard(5, 'Stacked', {
          revision: 3,
          placements: [
            { chart: { id: 1 }, layout: { x: 0, y: 0, w: 6, h: 5 } },
            { chart: { id: 2 }, layout: { x: 0, y: 5, w: 6, h: 5 } },
          ],
        })
      },
      ...c.handlers,
    })
    const user = userEvent.setup()
    renderApp('/dashboards/5?edit=1')
    await user.click(
      await screen.findByRole('button', { name: 'Settings of Load time' }),
    )
    const panel = screen.getByRole('complementary', { name: 'Settings of Load time' })
    const row = within(panel).getByLabelText('Row')
    await user.clear(row)
    await user.type(row, '5{Enter}')
    expect(row).toHaveValue(5)
    // The same again moves it back above, then down past the other again.
    await user.clear(row)
    await user.type(row, '0{Enter}')
    expect(row).toHaveValue(0)
    await user.clear(row)
    await user.type(row, '1{Enter}')
    expect(row).toHaveValue(5)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]!.placements).toEqual([
      { chart: { id: 1 }, layout: { x: 0, y: 5, w: 6, h: 5 } },
      { chart: { id: 2 }, layout: { x: 0, y: 0, w: 6, h: 5 } },
    ])
  })

  it('orders the charts as the grid draws them, for layouts with holes', async () => {
    const c = charts()
    // Saved through the API: Load time sits below a hole, so the grid
    // draws it at the top, left of Frame rate.
    const holes = dashboard(5, 'Nightly', {
      placements: [
        { chart: { id: 2 }, layout: { x: 6, y: 0, w: 6, h: 2 } },
        { chart: { id: 1 }, layout: { x: 0, y: 5, w: 6, h: 4 } },
      ],
      charts: nightly.charts,
    })
    mockApi({ [path]: () => holes, ...c.handlers })
    renderApp('/dashboards/5')
    await waitFor(() => expect(screen.getAllByTestId('chart')).toHaveLength(2))
    const cells = screen.getAllByTestId('grid-cell')
    expect(within(cells[0]!).getByRole('link', { name: 'Load time' })).toBeVisible()
    expect(cells[0]).toHaveAttribute('data-layout', '0,0,6,4')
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
    await enterText(user, screen.getByRole('textbox', { name: /^Title/ }), ' runs')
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

describe('DashboardPage history and leaving', () => {
  it('restores an old revision of a dashboard', async () => {
    const c = charts()
    const restored: unknown[] = []
    mockApi({
      [path]: () => nightly,
      ...c.handlers,
      '/ui/api/v1/dashboards/5/revisions': () => [
        { revision: 3, title: 'Nightly', description: '', variables: [], placements: [], created_at: '2026-11-21T08:00:00Z' },
        { revision: 2, title: 'Nightly draft', description: '', variables: [], placements: [], created_at: '2026-11-20T08:00:00Z' },
      ],
      '/ui/api/v1/dashboards/5/restore': async (_, request) => {
        restored.push(await request.json())
        return problem(422, 'reference_not_found', 'chart 9 does not exist')
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboards/5')
    await user.click(await screen.findByRole('button', { name: 'History' }))
    const dialog = screen.getByRole('dialog', { name: 'History of Nightly' })
    await user.click(await within(dialog).findByRole('button', { name: /Revision 2/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Restore revision 2' }))
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }))
    expect(
      await within(dialog).findByText(/places a chart that has been deleted since/),
    ).toBeInTheDocument()
    expect(restored).toEqual([{ revision: 2, based_on: 3 }])
  })

  it('restores an old revision, and after a conflict bases the retry on the latest', async () => {
    const c = charts()
    const restored: unknown[] = []
    let latest = 3
    mockApi({
      [path]: () => ({ ...nightly, revision: latest }),
      ...c.handlers,
      '/ui/api/v1/dashboards/5/revisions': () => [
        { revision: 3, title: 'Nightly', description: '', variables: [], placements: [], created_at: '2026-11-21T08:00:00Z' },
        { revision: 2, title: 'Nightly draft', description: '', variables: [], placements: [], created_at: '2026-11-20T08:00:00Z' },
      ],
      '/ui/api/v1/dashboards/5/restore': async (_, request) => {
        const body = (await request.json()) as { based_on: number }
        restored.push(body)
        return body.based_on < 4
          ? problem(409, 'dashboard_changed', 'dashboard 5 was changed')
          : { ...nightly, revision: 5 }
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboards/5')
    const restore = async () => {
      await user.click(await screen.findByRole('button', { name: 'History' }))
      const dialog = screen.getByRole('dialog', { name: 'History of Nightly' })
      await user.click(await within(dialog).findByRole('button', { name: /Revision 2/ }))
      await user.click(within(dialog).getByRole('button', { name: 'Restore revision 2' }))
      await user.click(within(dialog).getByRole('button', { name: 'Restore' }))
      return dialog
    }
    // Someone saved revision 4 meanwhile.
    latest = 4
    const dialog = await restore()
    expect(
      await within(dialog).findByText(/Someone else saved a new revision/),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await restore()
    await waitFor(() => expect(restored).toHaveLength(2))
    expect(restored).toEqual([
      { revision: 2, based_on: 3 },
      { revision: 2, based_on: 4 },
    ])
  })

  it('asks before leaving the editor with changes', async () => {
    const c = charts()
    mockApi({ [path]: () => nightly, ...c.handlers })
    const user = userEvent.setup()
    const router = renderApp('/dashboards/5?edit=1')
    const title = await screen.findByRole('textbox', { name: /^Title/ })
    await enterText(user, title, ' (new)')
    // The side menu's link.
    await user.click(
      within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole(
        'link',
        { name: 'Dashboards' },
      ),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Discard your changes?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(router.state.location.pathname).toBe('/dashboards/5')
    expect(screen.getByRole('textbox', { name: /^Title/ })).toHaveValue('Nightly (new)')
  })
})
