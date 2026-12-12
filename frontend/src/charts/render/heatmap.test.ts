import { describe, expect, it } from 'vitest'
import type { ChartOption, HeatmapSeriesOption } from '../echarts'
import { buildCharts } from './build'
import { ctx, frame, frames, group, groups, viz } from './testData'

const series = (option: ChartOption) =>
  [option.series ?? []].flat() as HeatmapSeriesOption[]

describe('heatmaps', () => {
  const f = (rows: [string, number, number | null][]) =>
    frame(
      {},
      ['mean:ms'],
      rows.map(([, , v]) => [v]),
      rows.map(([device, w]) => ({ 'device.name': device, 'param.w': w })),
    )

  it('color a cell per point and set cells without a value apart', () => {
    const [chart] = buildCharts(
      viz({ type: 'heatmap', x: 'param.w', y: 'device.name', value: 'mean' }),
      frames(f([['a', 10, 5], ['a', 20, 15], ['b', 10, null]])),
      ctx,
    )
    const option = chart!.option
    expect(option.xAxis).toMatchObject({ type: 'category', data: ['10', '20'] })
    expect(option.yAxis).toMatchObject({ type: 'category', data: ['a', 'b'] })
    const [cells, empty] = series(option)
    // [x, y, color, value, unit]; without a color, the reason follows.
    expect(cells!.data).toEqual([[0, 0, 5, 5, 0], [1, 0, 15, 15, 0]])
    expect(empty).toMatchObject({ id: 'no-value', data: [[0, 1, 0, null, 0, 0]] })
    const label = (empty!.label as { formatter: (p: unknown) => string }).formatter
    expect(label({ value: [0, 1, 0, null, 0, 0] })).toBe('no value')
    expect(label({ value: [0, 1, 0, 0, 0, 1] })).toBe('not on the log scale')
    expect(option.visualMap).toMatchObject([
      { min: 5, max: 15, dimension: 2, seriesIndex: 0, text: ['15 ms', '5 ms'] },
      // Every heatmap series needs a visual map: no value in one color.
      { seriesIndex: 1, show: false },
    ])
    expect(chart!.skipped.noValue).toBe(1)
  })

  it('call a computed value without a value not computable, as lines and tables do', () => {
    const [chart] = buildCharts(
      {
        ...viz({ type: 'heatmap', x: 'param.w', y: 'device.name', value: 'mean' }),
        computed: ['mean'],
      },
      frames(f([['a', 10, null]])),
      ctx,
    )
    const [, empty] = series(chart!.option)
    const label = (empty!.label as { formatter: (p: unknown) => string }).formatter
    expect(label({ value: [0, 0, 0, null, 0, 0] })).toBe('not computable')
    const tip = [chart!.option.tooltip].flat()[0] as { formatter: (p: unknown) => string }
    expect(tip.formatter({ value: [0, 0, 0, null, 0] })).toContain('not computable')
  })

  it('keep the same number in two units apart as two categories', () => {
    // The server converts categories only where their axis names a unit.
    const g = (unit: string, v: number) =>
      frame({}, ['mean:ms'], [[v]], [{ 'device.name': 'a', 'param.w': { value: 10, unit } }])
    const [chart] = buildCharts(
      viz({ type: 'heatmap', x: 'param.w', y: 'device.name', value: 'mean' }),
      frames(g('MB', 1), g('kB', 2)),
      ctx,
    )
    expect(chart!.option.xAxis).toMatchObject({ data: ['10 MB', '10 kB'] })
    const [cells] = series(chart!.option)
    expect((cells!.data as number[][]).map((c) => c[0])).toEqual([0, 1])
  })

  it('show a value without a unit without the unit of other cells', () => {
    const plain = frame({}, ['mean'], [[7]], [{ 'device.name': 'b', 'param.w': 10 }])
    const [chart] = buildCharts(
      viz({ type: 'heatmap', x: 'param.w', y: 'device.name', value: 'mean' }),
      frames(f([['a', 10, 5]]), plain),
      ctx,
    )
    const [cells] = series(chart!.option)
    expect(cells!.data).toEqual([[0, 0, 5, 5, 0], [0, 1, 7, 7, 1]])
    const tip = [chart!.option.tooltip].flat()[0] as { formatter: (p: unknown) => string }
    const html = tip.formatter({ value: [0, 1, 7, 7, 1] })
    expect(html).toContain('<b>7</b>')
    // Values with and without a unit: the scale's ends go without one.
    expect([chart!.option.visualMap].flat()[0]).toMatchObject({ text: ['7', '5'] })
  })

  it('give cells of one value the full color and say the value', () => {
    const [chart] = buildCharts(
      viz({ type: 'heatmap', x: 'param.w', y: 'device.name', value: 'mean' }),
      frames(f([['a', 10, 5], ['b', 10, 5]])),
      ctx,
    )
    expect([chart!.option.visualMap].flat()[0]).toMatchObject({
      min: 4,
      max: 5,
      text: ['5 ms', '5 ms'],
    })
  })

  it('share the colors of the panels and color by the logarithm', () => {
    const tree = groups(
      group({ 'run.id': 'r1' }, frames(f([['a', 10, 10]]))),
      group({ 'run.id': 'r2' }, frames(f([['a', 10, 1000]]))),
    )
    const charts = buildCharts(
      viz({
        type: 'heatmap',
        x: 'param.w',
        y: 'device.name',
        value: 'mean',
        axes: { value: { log: true } },
      }),
      tree,
      ctx,
    )
    expect(charts).toHaveLength(2)
    for (const c of charts) {
      expect([c.option.visualMap].flat()[0]).toMatchObject({ min: 1, max: 3 })
    }
    expect(series(charts[1]!.option)[0]!.data).toEqual([[0, 0, 3, 1000, 0]])
  })

  it('leave points without a cell out of the colors panels share', () => {
    const missing = frame({}, ['mean:ms'], [[1000]], [{ 'device.name': 'a' }])
    const tree = groups(
      group({ 'run.id': 'r1' }, frames(f([['a', 10, 10]]))),
      group({ 'run.id': 'r2' }, frames(f([['a', 10, 20]]), missing)),
    )
    const charts = buildCharts(
      viz({ type: 'heatmap', x: 'param.w', y: 'device.name', value: 'mean' }),
      tree,
      ctx,
    )
    for (const c of charts) {
      expect([c.option.visualMap].flat()[0]).toMatchObject({ min: 10, max: 20 })
    }
    expect(charts[1]!.skipped).toMatchObject({ missing: 1 })
  })

  it('give the ends of the scale no unit where the values come in several', () => {
    const other = frame(
      {},
      ['mean:frames'],
      [[5]],
      [{ 'device.name': 'b', 'param.w': 10 }],
    )
    const [chart] = buildCharts(
      viz({ type: 'heatmap', x: 'param.w', y: 'device.name', value: 'mean' }),
      frames(f([['a', 10, 15]]), other),
      ctx,
    )
    expect([chart!.option.visualMap].flat()[0]).toMatchObject({ text: ['15', '5'] })
  })
})
