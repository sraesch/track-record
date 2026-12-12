import i18n from 'i18next'
import { describe, expect, it } from 'vitest'
import { type FieldSpec, nodeTypeInfo } from '../model/catalogue'
import type { NodeType } from '../model/types'
import { isSet, summarize } from './summary'

const t = i18n.t.bind(i18n)

const field = (type: NodeType, name: string): FieldSpec => {
  const found = nodeTypeInfo(type).fields.find((f) => f.name === name)
  if (!found) throw new Error(`${type}.${name}`)
  return found
}

describe('summarize', () => {
  it('shows an expression as it is, and nothing when it is empty', () => {
    expect(summarize(t, field('source', 'metric'), { metric: 'max(series.fps)' })).toBe('max(series.fps)')
    expect(summarize(t, field('source', 'metric'), { metric: ' ' })).toBeUndefined()
  })

  it('shows a variable by its name', () => {
    expect(summarize(t, field('source', 'metric'), { metric: { var: 'm' } })).toBe('$m')
  })

  it('names the fields of a run filter', () => {
    expect(
      summarize(t, field('source', 'filter'), {
        filter: { latest_runs: 10, sut_branch: { var: 'branch' } },
      }),
    ).toBe('Latest runs: 10 · Branch: $branch')
    expect(summarize(t, field('source', 'filter'), { filter: {} })).toBeUndefined()
  })

  it('writes conditions and sort keys short', () => {
    expect(
      summarize(t, field('filter', 'conditions'), {
        conditions: [
          { attribute: 'x', op: '>=', value: 10 },
          { attribute: 'param.mode', op: 'exists' },
          { attribute: 'device.name', op: '=', value: 'a' },
        ],
      }),
    ).toBe('x ≥ 10 · param.mode exists · device.name = a')
    expect(
      summarize(t, field('sort', 'by'), { by: [{ key: 'run.start' }, { key: 'mean', desc: true }] }),
    ).toBe('run.start ↑ · mean ↓')
  })

  it('lists attributes and functions', () => {
    expect(summarize(t, field('group', 'by'), { by: ['device', { var: 'along' }] })).toBe(
      'device, $along',
    )
    expect(summarize(t, field('group', 'by'), { by: [] })).toBeUndefined()
    expect(
      summarize(t, field('reduce', 'functions'), {
        functions: ['mean', { function: 'percentile', p: 95 }],
      }),
    ).toBe('mean, p95')
  })

  it('reads a combine and a match key from several settings', () => {
    expect(summarize(t, field('combine', 'combine'), { functions: ['mean'], column: 'y' })).toBe(
      'mean of y',
    )
    expect(
      summarize(t, field('combine', 'combine'), {
        expressions: [{ name: 'ratio', expression: 'a.mean / b.mean' }],
      }),
    ).toBe('ratio = a.mean / b.mean')
    expect(summarize(t, field('match', 'key'), { only: ['case'] })).toBe('Only case')
    expect(summarize(t, field('match', 'key'), {})).toBeUndefined()
  })

  it('shows the axes that are set', () => {
    expect(
      summarize(t, field('line', 'axes'), { axes: { y: { unit: 's', log: true } } }),
    ).toBe('y: s, log')
  })
})

describe('isSet', () => {
  it('knows settings that one field edits together', () => {
    expect(isSet(field('match', 'key'), { except: [] })).toBe(true)
    expect(isSet(field('match', 'key'), { unmatched: 'keep' })).toBe(false)
    expect(isSet(field('source', 'unit'), { unit: 'ms' })).toBe(true)
  })
})
