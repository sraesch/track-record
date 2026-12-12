import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { AttachmentMeta } from '../../api/client'
import { ChartView } from './ChartView'
import { frame, frames, group, groups, trendFrame, viz } from './testData'

const lines = (chart: HTMLElement) =>
  within(chart)
    .getAllByRole('listitem')
    .map((li) => li.textContent)

describe('ChartView', () => {
  it('draws a chart per panel with its lines and says what has no value', async () => {
    const tree = groups(
      group({ 'param.codec': 'h264' }, frames(trendFrame('a', [1, null, 3]), trendFrame('b', [1, 2, 3]))),
      group({ 'param.codec': 'av1' }, frames(trendFrame('a', [1, 2, 3]))),
    )
    render(
      <ChartView
        viz={viz({ type: 'line', x: 'run.started_at', y: 'mean', levels: ['panel'] })}
        tree={tree}
      />,
    )
    const charts = await screen.findAllByTestId('chart')
    expect(charts).toHaveLength(2)
    expect(lines(charts[0]!)).toEqual([
      'device.name: a: 3 points',
      'device.name: b: 3 points',
    ])
    expect(lines(charts[1]!)).toEqual(['device.name: a: 3 points'])
    expect(screen.getByText('param.codec: h264')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Line chart of mean of load_time (ms) over run.started_at; param.codec: av1; 1 series',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('1 point has no value: the line has a gap there.'),
    ).toBeInTheDocument()
  })

  it('says which points lack a place on an axis or the log scale', async () => {
    const f = frame({}, ['y:ms'], [[0], [5], [7]], [
      { 'param.w': 1 },
      { 'param.w': 2 },
      {},
    ])
    render(
      <ChartView
        viz={viz({ type: 'scatter', x: 'param.w', y: 'y', axes: { y: { log: true } } })}
        tree={frames(f)}
      />,
    )
    expect(await screen.findByTestId('chart')).toHaveTextContent(': 1 points')
    expect(
      screen.getByText(
        '1 point has no value on an axis, or one the axis cannot show, and is not drawn.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        '1 point is 0 or below and cannot be shown on the log scale.',
      ),
    ).toBeInTheDocument()
  })

  it('says which boxes the log scale cannot show', async () => {
    render(
      <ChartView
        viz={viz({ type: 'box', category: 'device.name', value: 'y', axes: { value: { log: true } } })}
        tree={frames(frame({ 'device.name': 'a' }, ['y'], [[0], [2]]))}
      />,
    )
    expect(
      await screen.findByText(
        '1 box has values of 0 or below and cannot be shown on the log scale.',
      ),
    ).toBeInTheDocument()
  })

  it('shows a table with no value and differences to the partner', () => {
    const f = frame(
      { 'device.name': 'a', 'sut.id': 2, 'b.sut.id': 1 },
      ['mean:ms'],
      [[null]],
    )
    render(
      <ChartView
        viz={viz({ type: 'table', columns: ['device.name', 'sut.id', 'mean'], differs: ['sut.id'] })}
        tree={frames(f)}
      />,
    )
    const table = screen.getByRole('table', { name: "Table of the chart's data" })
    expect(within(table).getByText('no value')).toBeInTheDocument()
    expect(within(table).getByText('ms')).toBeInTheDocument()
    expect(
      within(table).getByLabelText('sut.id is 2 here and 1 in b.sut.id.'),
    ).toBeInTheDocument()
  })

  it('shows single values with their difference', () => {
    render(
      <ChartView
        viz={viz({ type: 'value', value: 'a', compare: 'b' })}
        tree={frames(frame({}, ['a:s', 'b:s'], [[1.2, 1]]))}
      />,
    )
    const values = screen.getByRole('region', { name: 'Values of the chart' })
    expect(within(values).getByText('1.2 s')).toBeInTheDocument()
    expect(
      within(values).getByText('+0.2 s (+20 %) against 1 s'),
    ).toBeInTheDocument()
  })

  it('says when there is no data', () => {
    render(<ChartView viz={viz({ type: 'scatter', x: 'x', y: 'y' })} tree={frames()} />)
    expect(screen.getByText('The chart has no data.')).toBeInTheDocument()
  })

  it('marks the attachments of samples and opens them from the pin or the list', async () => {
    const user = userEvent.setup()
    const attachment = {
      id: 'a1',
      run_id: 'r1',
      case_execution_id: 'ce1',
      sample_id: 's1',
      file_name: 'frame-0051.log',
      content_type: 'text/plain',
      size_bytes: 10,
      sha256: 'ab',
      created_at: '2026-11-20T03:44:00Z',
      metadata: { time: { value: 1.5, unit: 's' }, camera: 'front' },
    } as unknown as AttachmentMeta
    const tree = frames(
      frame({ 'sample.id': 's1' }, ['x:ms:time', 'y:fps'], [[0, 10], [2000, 30]]),
    )
    render(
      <MemoryRouter>
        <ChartView
          viz={viz({ type: 'line', x: 'x', y: 'y', attachments: true })}
          tree={tree}
          attachments={[
            { attachment, places: [{ dimension: 'time', unit: 'ms', x: 1500 }] },
          ]}
        />
      </MemoryRouter>,
    )
    const marker = await screen.findByRole('button', { name: 'marker a1' })
    const list = within(screen.getByRole('region', { name: 'Attachments' }))
    expect(list.getByText('time: 1,500 ms · camera: front')).toBeInTheDocument()

    expect(
      screen.getByText(/Line chart of y .*; 1 series; 1 attachment marked/),
    ).toBeInTheDocument()
    await user.hover(marker)
    expect(screen.getByText('Click to open')).toBeInTheDocument()
    // Not an image: its type and size instead of a picture.
    expect(screen.getByText('text/plain · 10 bytes')).toBeInTheDocument()
    await user.click(marker)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('camera: front · time: 1.5 s')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))

    await user.click(list.getByRole('button', { name: 'Open frame-0051.log' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('lists no attachments for a chart without the setting', async () => {
    const tree = frames(frame({ 'sample.id': 's1' }, ['x:ms:time', 'y:fps'], [[0, 10]]))
    render(
      <ChartView
        viz={viz({ type: 'line', x: 'x', y: 'y' })}
        tree={tree}
        attachments={[]}
      />,
    )
    await screen.findByTestId('chart')
    expect(screen.queryByRole('region', { name: 'Attachments' })).not.toBeInTheDocument()
  })
})
