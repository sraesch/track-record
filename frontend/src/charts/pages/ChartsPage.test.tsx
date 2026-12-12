import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockApi, problem } from '../../test/api'
import { chart, summary } from '../../test/charts'
import { currentQuery, renderApp } from '../../test/render'

const list = '/ui/api/v1/charts'
const load = chart(1, 'Load time', { description: 'Nightly trend' })
const fps = chart(2, 'Frame rate')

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

  it('opens the editor for a new chart and for a copy', async () => {
    mockApi({ [list]: () => [summary(load)] })
    renderApp('/charts')
    expect(await screen.findByRole('link', { name: 'New chart' })).toHaveAttribute(
      'href',
      '/charts/new',
    )
    expect(screen.getByRole('link', { name: 'Help: Charts' })).toHaveAttribute('href', '/help/charts/saved-charts')
    expect(await screen.findByRole('link', { name: 'Duplicate Load time' })).toHaveAttribute(
      'href',
      '/charts/new?from=1',
    )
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
