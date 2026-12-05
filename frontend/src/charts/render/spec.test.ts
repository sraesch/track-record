import { describe, expect, it } from 'vitest'
import { computedColumns, resolveVisualization, visualizationOf } from './spec'

describe('visualizationOf', () => {
  it('finds the node of a chart type', () => {
    const spec = {
      nodes: [
        { id: 'runs', type: 'source', metric: 'load_time' },
        { id: 'chart', type: 'line', input: 'runs', x: 'x', y: 'y' },
      ],
    }
    expect(visualizationOf(spec)?.id).toBe('chart')
    expect(visualizationOf({ nodes: [] })).toBeUndefined()
    expect(visualizationOf({})).toBeUndefined()
  })
})

describe('resolveVisualization', () => {
  it('puts the group levels of a heatmap only on panels by default', () => {
    const viz = resolveVisualization(
      { id: 'chart', type: 'heatmap', x: 'run.id', y: 'case', value: 'y' },
      {},
      [],
    )
    expect(viz.levels).toEqual(['panel'])
  })

  it('puts in values, then defaults, and fills what a spec leaves out', () => {
    const viz = resolveVisualization(
      {
        id: 'chart',
        type: 'line',
        x: { var: 'x' },
        y: { var: 'y' },
        marks: { var: 'marks' },
        axes: { y: { unit: { var: 'unit' }, log: true } },
      },
      { x: 'run.started_at' },
      [
        { name: 'y', type: 'attribute', default: 'mean' },
        { name: 'marks', type: 'attribute', list: true, default: ['sut.id'] },
      ],
    )
    expect(viz).toMatchObject({
      type: 'line',
      x: 'run.started_at',
      y: 'mean',
      marks: ['sut.id'],
      levels: ['panel', 'color'],
      // The server converts the unit; only the scale is drawn here.
      axes: { y: { log: true } },
    })
  })

  it('keeps the levels of the spec and fills the lists of a table', () => {
    const viz = resolveVisualization({
      id: 'chart',
      type: 'table',
      columns: ['run.id'],
      levels: ['color'],
    })
    expect(viz).toMatchObject({ levels: ['color'], differs: [] })
  })

  it('splices variables into lists and leaves out optional ones', () => {
    const viz = resolveVisualization(
      {
        id: 'chart',
        type: 'table',
        columns: [{ var: 'along' }, { var: 'exclude' }, 'a.mean'],
        across: { var: 'across' },
        differs: ['sut.id', { var: 'exclude' }],
      },
      { along: ['param.codec', 'param.size'] },
      [
        { name: 'along', type: 'attribute', list: true, default: ['run.id'] },
        { name: 'exclude', type: 'attribute', list: true, optional: true },
        { name: 'across', type: 'attribute', list: true, optional: true },
      ],
    )
    expect(viz).toMatchObject({
      columns: ['param.codec', 'param.size', 'a.mean'],
      differs: ['sut.id'],
    })
    expect(viz).not.toHaveProperty('across')
  })

  it('rejects a variable without a value', () => {
    expect(() =>
      resolveVisualization({ id: 'c', type: 'value', value: { var: 'v' } }),
    ).toThrow('"v"')
  })
})

describe('computedColumns', () => {
  it('names the columns of combine expressions', () => {
    expect(
      computedColumns({
        nodes: [
          { id: 'c', type: 'combine', expressions: [{ name: 'difference' }, { name: 'ratio' }] },
          { id: 'b', type: 'combine', functions: ['mean'] },
          { id: 'chart', type: 'table' },
        ],
      }),
    ).toEqual(['difference', 'ratio'])
    expect(computedColumns({})).toEqual([])
  })
})
