import { describe, expect, it } from 'vitest'
import type { ChartOption, ScatterSeriesOption } from '../echarts'
import { buildCharts } from './build'
import { ctx, frame, frames, viz } from './testData'

const series = (option: ChartOption) =>
  [option.series ?? []].flat() as ScatterSeriesOption[]

describe('scatter plots', () => {
  it('put a parameter on x and count points without a place', () => {
    const f = (device: string, rows: [number | null, number | null][]) =>
      frame(
        { 'device.name': device, metric: 'load_time' },
        ['y:s'],
        rows.map(([, y]) => [y]),
        rows.map(([size]) => ({
          'param.size': size === null ? undefined : { value: size, unit: 'MB' },
        })),
      )
    const [chart] = buildCharts(
      viz({ type: 'scatter', x: 'param.size', y: 'y' }),
      frames(
        f('a', [
          [10, 1.5],
          [20, null],
        ]),
        f('b', [[30, 2.5]]),
      ),
      ctx,
    )
    expect(chart!.option.xAxis).toMatchObject({ type: 'value', name: 'param.size (MB)' })
    expect(chart!.option.yAxis).toMatchObject({ type: 'value', name: 'load_time (s)' })
    expect(series(chart!.option).map((s) => [s.type, s.name, s.data])).toEqual([
      ['scatter', 'device.name: a', [{ value: [10, 1.5], units: ['MB', 's'] }]],
      ['scatter', 'device.name: b', [{ value: [30, 2.5], units: ['MB', 's'] }]],
    ])
    expect(chart!.skipped.noValue).toBe(1)
    expect(chart!.label).toBe(
      'Scatter plot of load_time (s) against param.size (MB); 2 series',
    )
  })
})
