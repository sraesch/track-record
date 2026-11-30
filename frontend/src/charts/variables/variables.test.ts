import { describe, expect, it } from 'vitest'
import {
  metricSuggestions,
  missingValues,
  parseDraft,
  parseValues,
  type Variable,
  valuesQuery,
  withValues,
} from './variables'

const v = (
  name: string,
  type: Variable['type'],
  extra: Partial<Variable> = {},
): Variable => ({ name, type, ...extra })

const roundTrip = (variable: Variable, value: unknown) =>
  parseValues([variable], withValues(new URLSearchParams(), [variable], { [variable.name]: value }))

describe('values in the URL', () => {
  it('keeps every type of value through the URL', () => {
    const cases: [Variable, unknown][] = [
      [v('branch', 'text'), 'main'],
      [v('empty', 'text'), ''],
      [v('n', 'number'), 2.5],
      [v('on', 'boolean'), false],
      [v('since', 'time'), '2026-11-29T10:00:00Z'],
      [v('metric', 'metric'), 'max(series.fps)'],
      [v('x', 'attribute'), 'run.started_at'],
      [v('branches', 'text', { list: true }), ['main', 'dev']],
      [v('none', 'number', { list: true }), []],
      [v('runs', 'run_filter'), { suite: 'web', status: ['failed', 'aborted'], latest_runs: 5 }],
      [v('all', 'run_filter'), {}],
      [v('filters', 'run_filter', { list: true }), [{ suite: 'a' }, { tag: ['x'] }]],
    ]
    for (const [variable, value] of cases) {
      expect(roundTrip(variable, value)).toEqual({
        values: { [variable.name]: value },
        invalid: {},
      })
    }
  })

  it('writes a run filter field by field', () => {
    const runs = v('runs', 'run_filter')
    const params = withValues(new URLSearchParams(), [runs], {
      runs: { suite: 'web', status: ['failed', 'aborted'] },
    })
    expect(params.toString()).toBe(
      'v.runs.suite=web&v.runs.status=failed&v.runs.status=aborted',
    )
  })

  it('leaves out values equal to the default and keeps other parameters', () => {
    const branch = v('branch', 'text', { default: 'main' })
    const params = withValues(new URLSearchParams('edit=1&v.branch=dev'), [branch], {
      branch: 'main',
    })
    expect(params.toString()).toBe('edit=1')
  })

  it('reports values that do not fit their variable', () => {
    const vars = [v('n', 'number'), v('since', 'time'), v('runs', 'run_filter')]
    const { values, invalid } = parseValues(
      vars,
      new URLSearchParams('v.n=abc&v.since=yesterday&v.runs.latest_runs=0'),
    )
    expect(values).toEqual({})
    expect(Object.keys(invalid)).toEqual(['n', 'since', 'runs'])
    expect(invalid.runs).toMatchObject({ kind: 'integer', field: 'latest_runs' })
  })

  it('rejects fields a run filter does not have', () => {
    expect(
      parseValues([v('runs', 'run_filter')], new URLSearchParams('v.runs.nope=1')).invalid,
    ).toEqual({ runs: { kind: 'field', field: 'nope' } })
  })

  it('builds a query that links to the values', () => {
    expect(valuesQuery([v('branch', 'text')], { branch: 'main' })).toBe('?v.branch=main')
    expect(valuesQuery([v('branch', 'text')], {})).toBe('')
  })
})

describe('parseDraft', () => {
  it('checks the values of a run filter field', () => {
    const runs = v('runs', 'run_filter')
    expect(parseDraft(runs, { status: ['done'] })).toMatchObject({
      error: { kind: 'option', field: 'status' },
    })
    expect(parseDraft(runs, { param: ['width'] })).toMatchObject({
      error: { kind: 'param' },
    })
    expect(parseDraft(runs, { run_id: ['x'] })).toMatchObject({
      error: { kind: 'uuid' },
    })
    // An empty field filters nothing and is left out.
    expect(parseDraft(runs, { suite: ' ', tag: [] })).toEqual({ value: {} })
  })

  it('reads numbers as JSON writes them and keeps spaces in texts', () => {
    expect(parseDraft(v('n', 'number'), '0x10')).toMatchObject({ error: { kind: 'number' } })
    expect(parseDraft(v('n', 'number'), ' 2')).toMatchObject({ error: { kind: 'number' } })
    expect(parseDraft(v('n', 'number'), '-1.5e3')).toEqual({ value: -1500 })
    expect(parseDraft(v('runs', 'run_filter'), { sut_branch: ' x ' })).toEqual({
      value: { sut_branch: ' x ' },
    })
  })

  it('needs a metric expression', () => {
    expect(parseDraft(v('m', 'metric'), ' ')).toEqual({ error: { kind: 'empty' } })
  })
})

describe('missingValues', () => {
  it('names the variables without a value and without a default', () => {
    const vars = [v('a', 'text'), v('b', 'text', { default: 'x' }), v('c', 'number')]
    expect(missingValues(vars, { c: 1 })).toEqual(['a'])
  })

  it('does not need a value for an optional variable', () => {
    const vars = [v('unit', 'text', { optional: true }), v('m', 'metric')]
    expect(missingValues(vars, {})).toEqual(['m'])
  })

  it('suggests metrics as expressions, quoted where the name needs it', () => {
    // Issue 52: `frame-time` was suggested as is and read as frame - time.
    expect(metricSuggestions(['fps', 'frame-time'], ['speed', 'load time'])).toEqual([
      'fps',
      '`frame-time`',
      'derived.speed',
      'derived.`load time`',
    ])
  })
})
