import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { chartRunEvents, mockApi, ndjson } from '../../test/api'
import { builtinChart, chart, summary, trendTree } from '../../test/charts'
import { currentQuery, renderApp } from '../../test/render'
import { frame, frames } from '../render/testData'

const trends = builtinChart('trends')

/** The events of a run whose line carries an annotation. */
function withAnnotation() {
  return chartRunEvents(trendTree).map((e) =>
    e.type === 'result'
      ? {
          ...e,
          annotations: [
            {
              id: 'a1',
              run_id: 'r1',
              test_case_id: null,
              occurred_at: null,
              body: 'new driver',
              created_at: '2026-11-01T12:00:00Z',
              updated_at: '2026-11-01T12:00:00Z',
            },
          ],
        }
      : e,
  )
}

describe('built-in charts', () => {
  it('show on their own page with the values in the URL, and cannot change', async () => {
    const bodies: unknown[] = []
    mockApi({
      '/ui/api/v1/charts/trends': () => trends,
      '/ui/api/v1/charts/trends/run': async (_, request) => {
        bodies.push(await request.json())
        return ndjson(withAnnotation())
      },
    })
    renderApp('/trends?v.metric=load_time')
    expect(await screen.findByRole('heading', { name: 'Trends' })).toBeInTheDocument()
    expect(await screen.findByTestId('chart')).toBeInTheDocument()
    expect(bodies[0]).toEqual({ variables: { metric: 'load_time' } })
    // The annotations the line covers are listed under it.
    const notes = screen.getByRole('region', { name: 'Annotations' })
    expect(within(notes).getByText('new driver')).toBeInTheDocument()
    // Only a copy can be changed.
    expect(screen.getByRole('link', { name: 'Duplicate' })).toHaveAttribute(
      'href',
      '/charts/new?from=trends',
    )
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'History' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.getByText('Built-in')).toBeInTheDocument()
    // The help explains this chart on a page of its own.
    expect(screen.getByRole('link', { name: 'Help: Trends' })).toHaveAttribute(
      'href',
      '/help/built-in-charts/trends',
    )
  })

  it('mark the attachments of the samples on Series and open them', async () => {
    const user = userEvent.setup()
    const series = builtinChart('series')
    const spec = {
      ...series.spec,
      nodes: [
        { id: 'samples', type: 'source', metric: { var: 'metric' } },
        { id: 'chart', type: 'line', input: 'samples', x: 'x', y: 'y', attachments: true },
      ],
    }
    const tree = frames(
      frame({ 'sample.id': 's1' }, ['x:s:time', 'y:fps'], [[0, 50], [10, 60]]),
    )
    const attachment = {
      id: 'shot',
      run_id: 'r1',
      case_execution_id: 'ce1',
      sample_id: 's1',
      file_name: 'frame-0051.png',
      content_type: 'image/png',
      size_bytes: 10,
      sha256: 'ab',
      created_at: '2026-11-20T03:44:00Z',
      metadata: { time: { value: 5.1, unit: 's' } },
    }
    mockApi({
      '/ui/api/v1/charts/series': () => ({ ...series, spec }),
      '/ui/api/v1/charts/series/run': () =>
        ndjson(
          chartRunEvents(tree).map((e) =>
            e.type === 'result'
              ? { ...e, attachments: [{ attachment, places: [{ dimension: 'time', unit: 's', x: 5.1 }] }] }
              : e,
          ),
        ),
      '/ui/api/v1/attachments/shot/content': () =>
        new Response(new Blob(['png']), { headers: { 'content-type': 'image/png' } }),
    })
    renderApp('/series?v.metric=series.fps')
    const marker = await screen.findByRole('button', { name: 'marker shot' })
    const list = within(screen.getByRole('region', { name: 'Attachments' }))
    expect(list.getByText('time: 5.1 s')).toBeInTheDocument()
    await user.click(marker)
    expect(await screen.findByRole('dialog', { name: 'frame-0051.png' })).toBeInTheDocument()
  })

  it('asks for the values a run needs before it runs', async () => {
    let ran = false
    mockApi({
      '/ui/api/v1/charts/compare': () => builtinChart('compare'),
      '/ui/api/v1/charts/compare/run': () => {
        ran = true
        return ndjson(chartRunEvents(trendTree))
      },
    })
    renderApp('/compare')
    expect(await screen.findByRole('heading', { name: 'Compare' })).toBeInTheDocument()
    expect(await screen.findByText(/metric/)).toBeInTheDocument()
    expect(ran).toBe(false)
  })

  it('move from /charts/<name> to their page, values kept', async () => {
    mockApi({
      '/ui/api/v1/charts/series': () => builtinChart('series'),
      '/ui/api/v1/charts/series/run': () => ndjson(chartRunEvents(trendTree)),
    })
    const router = renderApp('/charts/series?v.metric=series.fps')
    await waitFor(() => expect(router.state.location.pathname).toBe('/series'))
    expect(currentQuery(router)).toBe('v.metric=series.fps')
  })

  it('are listed first; they can be duplicated, not deleted', async () => {
    const load = chart(1, 'Load time')
    mockApi({
      '/ui/api/v1/charts': () => [
        { builtin: 'trends', title: 'Trends', description: 'x' },
        summary(load),
      ],
    })
    renderApp('/charts')
    const table = await screen.findByRole('table', { name: 'Charts' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(within(rows[0]!).getByRole('link', { name: 'Trends' })).toHaveAttribute(
      'href',
      '/trends',
    )
    expect(within(rows[0]!).getByText('Built-in')).toBeInTheDocument()
    expect(
      within(rows[0]!).getByRole('link', { name: 'Duplicate Trends' }),
    ).toHaveAttribute('href', '/charts/new?from=trends')
    expect(within(rows[0]!).queryByRole('button', { name: /^Delete/ })).toBeNull()
    expect(
      within(rows[1]!).getByRole('button', { name: 'Delete Load time' }),
    ).toBeInTheDocument()
  })

  it('duplicate as an own chart', async () => {
    mockApi({
      '/ui/api/v1/charts/trends': () => trends,
      '/ui/api/v1/charts/trends/run': () => ndjson(chartRunEvents(trendTree)),
      '/ui/api/v1/charts/validate': () => ({
        well_formed: true, previewable: true,
        valid: true,
        problems: [],
        nodes: {},
      }),
    })
    const user = userEvent.setup()
    renderApp('/trends?v.metric=load_time')
    await user.click(await screen.findByRole('link', { name: 'Duplicate' }))
    expect(await screen.findByLabelText(/^Title/)).toHaveValue('Copy of Trends')
    expect(screen.getByRole('heading', { name: 'New chart', level: 1 })).toBeInTheDocument()
  })
})
