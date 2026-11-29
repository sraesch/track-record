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

  it('reads blank lines as no filter', () => {
    expect(parseDraft(filters, ['{"suite":"a"}', '', ' '])).toEqual({
      value: [{ suite: 'a' }],
    })
  })
})
