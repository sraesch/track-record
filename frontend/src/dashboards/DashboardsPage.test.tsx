import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockApi } from '../test/api'
import { created, dashboard, summary } from '../test/charts'
import { enterText } from '../test/input'
import { currentQuery, renderApp } from '../test/render'

const path = '/ui/api/v1/dashboards/5'
// A dashboard with variables and placements, as the list duplicates it.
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
    expect(screen.getByRole('link', { name: 'Help: Dashboards' })).toHaveAttribute(
      'href',
      '/help/dashboards',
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

describe('DashboardsPage duplicate', () => {
  it('saves a copy with the variables and placements and opens it', async () => {
    const posted: unknown[] = []
    mockApi({
      '/ui/api/v1/dashboards': async (_, request) => {
        if (request.method !== 'POST') return [summary(nightly)]
        posted.push(await request.json())
        return created(dashboard(7, 'Copy of Nightly'))
      },
      [path]: () => nightly,
      '/ui/api/v1/dashboards/7': () => dashboard(7, 'Copy of Nightly'),
    })
    const user = userEvent.setup()
    const router = renderApp('/dashboards')
    await user.click(await screen.findByRole('button', { name: 'Duplicate Nightly' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboards/7'))
    expect(posted).toEqual([
      {
        title: 'Copy of Nightly',
        description: '',
        variables: nightly.variables,
        placements: nightly.placements,
      },
    ])
  })
})
