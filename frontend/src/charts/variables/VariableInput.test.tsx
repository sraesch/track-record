import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { createQueryClient } from '../../api/queryClient'
import { mockApi } from '../../test/api'
import { VariableInput } from './VariableInput'
import { type Draft, parseDraft, type Variable } from './variables'

const filters: Variable = { name: 'filters', type: 'run_filter', list: true }

function Harness() {
  const [draft, setDraft] = useState<Draft>([])
  return <VariableInput variable={filters} draft={draft} onChange={setDraft} />
}

describe('VariableInput', () => {
  it('takes several run filters, one per line', () => {
    render(<Harness />)
    const area = screen.getByLabelText(/^filters/)
    fireEvent.change(area, { target: { value: '{"suite":"a"}\n' } })
    // The new line stays, so a second filter can be typed.
    expect(area).toHaveValue('{"suite":"a"}\n')
    fireEvent.change(area, { target: { value: '{"suite":"a"}\n{"tag":["x"]}' } })
    expect(area).toHaveValue('{"suite":"a"}\n{"tag":["x"]}')
  })

  it('shows the error of a yes-or-no', () => {
    const flag: Variable = { name: 'flag', type: 'boolean' }
    render(
      <VariableInput variable={flag} draft="yes" onChange={() => undefined} error="Not yes or no" />,
    )
    const box = screen.getByRole('checkbox', { name: 'flag' })
    expect(box).toHaveAccessibleDescription('Not yes or no')
    expect(box).toBeInvalid()
  })

  it('shows a run filter from the URL that is not one until it is cleared', () => {
    const filter: Variable = { name: 'f', type: 'run_filter' }
    function One() {
      const [draft, setDraft] = useState<Draft>('abc')
      return <VariableInput variable={filter} draft={draft} onChange={setDraft} />
    }
    render(<One />)
    expect(screen.getByText('abc')).toBeInTheDocument()
    expect(screen.queryByText('No condition: every run.')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByText('No condition: every run.')).toBeInTheDocument()
  })

  it('reads blank lines as no filter', () => {
    expect(parseDraft(filters, ['{"suite":"a"}', '', ' '])).toEqual({
      value: [{ suite: 'a' }],
    })
  })

  it('suggests metrics quoted as an expression needs them', async () => {
    // Issue 52: `frame-time` was suggested as is and read as frame - time.
    mockApi({
      '/ui/api/v1/metrics': () => [{ name: 'frame-time' }],
      '/ui/api/v1/derived-metrics': () => [{ name: 'load time' }],
    })
    const metric: Variable = { name: 'm', type: 'metric' }
    render(
      <QueryClientProvider client={createQueryClient({ retry: false })}>
        <VariableInput variable={metric} draft="" onChange={() => undefined} />
      </QueryClientProvider>,
    )
    await userEvent.setup().click(screen.getByRole('combobox', { name: /^m/ }))
    expect(await screen.findByRole('option', { name: '`frame-time`' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'derived.`load time`' })).toBeInTheDocument()
  })
})
