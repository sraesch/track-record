import { describe, expect, it } from 'vitest'
import type { Variable } from '../charts/variables/variables'
import {
  type EditorPlacement,
  followRenames,
  mappingOf,
  rowErrors,
  savedPlacement,
  savedVariables,
  setMapping,
  type VarRow,
  varRow,
} from './dashboardModel'

const row = (key: number, change: Partial<VarRow>): VarRow => ({
  ...varRow({ name: `v${key}`, type: 'text' }, key),
  ...change,
})

describe('dashboard variables', () => {
  it('turns rows into variables with parsed defaults', () => {
    expect(
      savedVariables([
        row(0, { name: 'n', type: 'number', hasDefault: true, draft: '3' }),
        row(1, { name: 'tags', list: true, draft: ['x'] }),
      ]),
    ).toEqual([
      { name: 'n', type: 'number', default: 3 },
      { name: 'tags', type: 'text', list: true },
    ])
  })

  it('reports bad names, duplicates and defaults that do not fit', () => {
    const rows = [
      row(0, { name: 'a b' }),
      row(1, { name: 'x' }),
      row(2, { name: 'x' }),
      row(3, { name: 'n', type: 'number', hasDefault: true, draft: 'abc' }),
    ]
    expect(rowErrors(rows)).toEqual({
      0: { kind: 'name' },
      1: { kind: 'duplicate' },
      2: { kind: 'duplicate' },
      3: { kind: 'default', error: { kind: 'number', value: 'abc' } },
    })
    expect(savedVariables(rows)).toBeUndefined()
  })

  it('reads a variable with its default back', () => {
    expect(varRow({ name: 'b', type: 'boolean', default: true }, 4)).toEqual({
      key: 4,
      name: 'b',
      type: 'boolean',
      list: false,
      hasDefault: true,
      draft: 'true',
    })
  })
})

describe('placement mappings', () => {
  const n: Variable = { name: 'n', type: 'number' }
  const base: EditorPlacement = {
    uid: 0,
    chart: { id: 1 },
    layout: { x: 0, y: 0, w: 6, h: 4 },
    drafts: {},
  }

  it('switches between automatic, a dashboard variable and a fixed value', () => {
    const fromVar = setMapping(base, n, { kind: 'var', name: 'count' })
    expect(fromVar.variables).toEqual({ n: { var: 'count' } })
    expect(mappingOf(fromVar, 'n')).toEqual({ kind: 'var', name: 'count' })

    const fixed = setMapping(fromVar, n, { kind: 'value' })
    expect(mappingOf(fixed, 'n')).toEqual({ kind: 'value' })
    expect(fixed.variables).toEqual({})

    const auto = setMapping(fixed, n, { kind: 'auto' })
    expect(mappingOf(auto, 'n')).toEqual({ kind: 'auto' })
    expect(auto.drafts).toEqual({})
  })

  it('parses typed values when the dashboard is saved', () => {
    const typed = { ...base, drafts: { n: '5' } }
    expect(savedPlacement(typed, [n])).toEqual({
      placement: { chart: { id: 1 }, layout: base.layout, variables: { n: 5 } },
    })
    expect(savedPlacement({ ...base, drafts: { n: 'x' } }, [n])).toEqual({
      errors: { n: { kind: 'number', value: 'x' } },
    })
    // Without values, the placement has no variables at all.
    expect(savedPlacement(base, [n])).toEqual({
      placement: { chart: { id: 1 }, layout: base.layout },
    })
  })
})

describe('followRenames', () => {
  it('follows renamed variables and drops removed ones', () => {
    const draft = {
      title: 'd',
      description: '',
      variables: [row(0, { name: 'branch' }), row(1, { name: 'device' })],
      placements: [
        {
          uid: 0,
          chart: { id: 1 },
          layout: { x: 0, y: 0, w: 6, h: 4 },
          variables: { a: { var: 'branch' }, b: { var: 'device' }, c: 3 },
          drafts: {},
        },
      ],
    }
    const next = followRenames(draft, [row(0, { name: 'sut_branch' })])
    expect(next.placements[0]!.variables).toEqual({
      a: { var: 'sut_branch' },
      c: 3,
    })
  })
})
