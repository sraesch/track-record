import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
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
})
