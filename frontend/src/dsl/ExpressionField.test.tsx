import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ExpressionField } from './ExpressionField'
import { sidePosition } from './referencePosition'
import type { DslMode, DslNames, DslProblem } from './syntax'

const names: DslNames = {
  metrics: ['load_time', 'fps'],
  derived: ['throughput'],
  metricInfo: {
    load_time: { unit: 's', description: 'Until loaded.', measurements: true, seriesX: [] },
    fps: { unit: 'fps', description: 'Frame rate.', measurements: false, seriesX: ['s'] },
  },
  derivedInfo: { throughput: { unit: 'Mbit/s', description: '' } },
}

function Field({
  start = '',
  problems = [],
  mode,
}: {
  start?: string
  problems?: DslProblem[]
  mode?: DslMode
}) {
  const [value, setValue] = useState(start)
  // A router for the help link of the reference.
  return (
    <MemoryRouter>
      <ExpressionField
        label="Metric"
        value={value}
        onChange={setValue}
        problems={value === start ? problems : []}
        names={names}
        mode={mode}
      />
    </MemoryRouter>
  )
}

const expression = () => screen.findByRole('textbox', { name: 'Metric' })

describe('ExpressionField', () => {
  it('lists metrics, series, derived metrics and functions in the reference', async () => {
    const user = userEvent.setup()
    render(<Field start="2*" />)
    await expression()
    await user.click(screen.getByRole('button', { name: 'Reference' }))
    const panel = screen.getByRole('dialog', { name: 'Reference' })
    expect(within(panel).getByRole('searchbox')).toHaveFocus()
    // The help on the language opens in a new tab, keeping the expression.
    const help = within(panel).getByRole('link', { name: 'Help: Expression language' })
    expect(help).toHaveAttribute('href', '/help/expression-language')
    expect(help).toHaveAttribute('target', '_blank')

    // Metrics stored as scalars; units next to them.
    expect(within(panel).getByText('load_time')).toBeInTheDocument()
    expect(within(panel).getByText('s')).toBeInTheDocument()
    expect(within(panel).queryByText('fps')).toBeNull()

    await user.click(within(panel).getByRole('tab', { name: /Series/ }))
    expect(within(panel).getByText('series.fps')).toBeInTheDocument()
    expect(within(panel).getByText('fps over s')).toBeInTheDocument()

    // Clicking an entry inserts it.
    await user.click(within(panel).getByText('series.fps'))
    expect(await expression()).toHaveValue('2*series.fps')

    await user.click(within(panel).getByRole('tab', { name: /Functions/ }))
    await user.type(within(panel).getByRole('searchbox'), 'derivative')
    expect(within(panel).getAllByRole('button', { name: /rate\(s\)/ })).toHaveLength(1)
    await user.clear(within(panel).getByRole('searchbox'))
    await user.type(within(panel).getByRole('searchbox'), 'zzz')
    expect(within(panel).getByText('Nothing matches “zzz”.')).toBeInTheDocument()

    // Escape closes the panel.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Reference' })).toBeNull()
  })

  it('offers no reference in attribute expressions', async () => {
    render(<Field mode="attributes" />)
    await expression()
    expect(screen.queryByRole('button', { name: 'Reference' })).toBeNull()
  })

  it('fixes a series written as a scalar where the server sees a problem', async () => {
    const user = userEvent.setup()
    render(
      <Field
        start="mean(fps)"
        problems={[{ from: 5, to: 8, message: 'mean needs a series' }]}
      />,
    )
    expect(await expression()).toHaveAccessibleDescription(
      'fps is stored as a series and is written as series.fps.',
    )
    await user.click(screen.getByRole('button', { name: 'Use series.fps' }))
    expect(await expression()).toHaveValue('mean(series.fps)')
    expect(screen.queryByRole('button', { name: /Use/ })).toBeNull()
  })

  it('offers no fix without a problem', async () => {
    render(<Field start="mean(fps)" />)
    await expression()
    expect(screen.queryByRole('button', { name: /Use/ })).toBeNull()
  })
})

describe('sidePosition', () => {
  const viewport = { width: 1400, height: 900 }

  it('goes right of the anchor if it fits, else left, else at the edge', () => {
    expect(sidePosition({ top: 100, left: 300, right: 900 }, viewport)).toMatchObject({
      top: 100,
      left: 912,
    })
    expect(sidePosition({ top: 100, left: 600, right: 1300 }, viewport)).toMatchObject({
      left: 148,
    })
    expect(sidePosition({ top: 100, left: 100, right: 1300 }, viewport)).toMatchObject({
      left: 952,
    })
  })

  it('stays inside the window', () => {
    const style = sidePosition({ top: -40, left: 0, right: 500 }, viewport)
    expect(style).toMatchObject({ top: 8, maxHeight: 884 })
  })
})
