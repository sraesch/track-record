import { describe, expect, it } from 'vitest'
import type { Variable } from '../charts/variables/variables'
import {
  canonical,
  type EditorPlacement,
  editorDraft,
  mappingOf,
  rowErrors,
  savedPlacement,
  savedVariables,
  setMapping,
  type VarRow,
  varRow,
  withRows,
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
  const rows = [row(0, { name: 'count' })]
  const base: EditorPlacement = {
    uid: 0,
    chart: { id: 1 },
    layout: { x: 0, y: 0, w: 6, h: 4 },
    refs: {},
    drafts: {},
  }

  it('switches between automatic, a dashboard variable and a fixed value', () => {
    const fromVar = setMapping(base, n, { kind: 'var', key: 0 })
    expect(mappingOf(fromVar, 'n', rows)).toEqual({ kind: 'var', key: 0 })

    const fixed = setMapping(fromVar, n, { kind: 'value' })
    expect(mappingOf(fixed, 'n', rows)).toEqual({ kind: 'value' })

    const auto = setMapping(fixed, n, { kind: 'auto' })
    expect(mappingOf(auto, 'n', rows)).toEqual({ kind: 'auto' })
    expect(canonical(auto)).toBe(canonical(base))
    // An empty run filter typed as a value is a change.
    expect(canonical({ ...base, drafts: { f: {} } })).not.toBe(canonical(base))
  })

  it('takes a saved reference to a variable added since as that variable', () => {
    const saved = { ...base, variables: { n: { var: 'count' } } }
    expect(mappingOf(saved, 'n', rows)).toEqual({ kind: 'var', key: 0 })
    expect(mappingOf(saved, 'n', [])).toEqual({ kind: 'missing', name: 'count' })
  })

  it('parses typed values when the dashboard is saved', () => {
    const typed = { ...base, drafts: { n: '5' } }
    expect(savedPlacement(typed, [n], rows)).toEqual({
      placement: { chart: { id: 1 }, layout: base.layout, variables: { n: 5 } },
    })
    expect(savedPlacement({ ...base, drafts: { n: 'x' } }, [n], rows)).toEqual({
      errors: { n: { kind: 'number', value: 'x' } },
    })
    // Without values, the placement has no variables at all.
    expect(savedPlacement(base, [n], rows)).toEqual({
      placement: { chart: { id: 1 }, layout: base.layout },
    })
  })
})

describe('references to dashboard variables', () => {
  const dashboard = {
    id: 1,
    title: 'd',
    description: '',
    revision: 1,
    created_at: '',
    updated_at: '',
    charts: [],
    problems: [],
    variables: [{ name: 'branch', type: 'text' as const }],
    placements: [
      {
        chart: { id: 1 },
        layout: { x: 0, y: 0, w: 6, h: 4 },
        variables: { b: { var: 'branch' }, c: { var: 'gone' }, d: 3 },
      },
    ],
  }

  it('follow their variable by key, also past a name another one had', () => {
    const draft = editorDraft(dashboard)
    const placement = draft.placements[0]!
    expect(placement.refs).toEqual({ b: 0 })
    expect(mappingOf(placement, 'c', draft.variables)).toEqual({
      kind: 'missing',
      name: 'gone',
    })
    // A second variable passes through the first one's name while typed.
    const rows = [...draft.variables, row(1, { name: 'branch2' })]
    const renamed = [row(0, { name: 'sut_branch' }), rows[1]!]
    expect(savedPlacement(placement, [], rows)).toMatchObject({
      placement: { variables: { b: { var: 'branch' } } },
    })
    expect(savedPlacement(placement, [], renamed)).toMatchObject({
      placement: { variables: { b: { var: 'sut_branch' }, c: { var: 'gone' }, d: 3 } },
    })
    // A removed variable leaves the chart variable to its automatic value.
    expect(savedPlacement(placement, [], [rows[1]!])).toEqual({
      placement: {
        chart: { id: 1 },
        layout: placement.layout,
        variables: { c: { var: 'gone' }, d: 3 },
      },
    })
  })
})

describe('withRows', () => {
  it('drops references to removed rows, so a new row with their key gets none', () => {
    const draft = {
      title: 'd',
      description: '',
      variables: [row(0, { name: 'branch' }), row(1, { name: 'other' })],
      placements: [
        {
          uid: 0,
          chart: { id: 1 },
          layout: { x: 0, y: 0, w: 6, h: 4 },
          refs: { a: 0, b: 1 },
          drafts: {},
        },
      ],
    }
    const removed = withRows(draft, [draft.variables[0]!])
    expect(removed.placements[0]!.refs).toEqual({ a: 0 })
    // The next row added reuses key 1 and takes nobody's place.
    const added = withRows(removed, [draft.variables[0]!, row(1, { name: 'unrelated' })])
    expect(savedPlacement(added.placements[0]!, [], added.variables)).toMatchObject({
      placement: { variables: { a: { var: 'branch' } } },
    })
  })
})
