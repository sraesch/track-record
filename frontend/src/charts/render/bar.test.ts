import { describe, expect, it } from 'vitest'
import type { BarSeriesOption, ChartOption, CustomSeriesOption } from '../echarts'
import { barOffset } from './bar'
import { noneSkipped } from './axes'
import { buildCharts } from './build'
import { ctx, frame, frames, group, groups, viz } from './testData'


const none = noneSkipped()
const series = (option: ChartOption) =>
  [option.series ?? []].flat() as (BarSeriesOption | CustomSeriesOption)[]

describe('bar charts', () => {
  const f = (codec: string, rows: [string, number | null, number, number][]) =>
    frame(
      { 'param.codec': codec, metric: 'load_time' },
      ['mean:ms', 'ci_low:ms', 'ci_high:ms'],
      rows.map(([, m, lo, hi]) => [m, lo, hi]),
      rows.map(([device]) => ({ 'device.name': device })),
    )

  it('draw a bar per point by category, with errors and colors', () => {
    const tree = groups(
      group({ 'param.codec': 'h264' }, frames(f('h264', [['a', 10, 9, 11], ['b', null, 1, 2]]))),
      group({ 'param.codec': 'av1' }, frames(f('av1', [['b', 20, 18, 22]]))),
    )
    const [chart] = buildCharts(
      viz({
        type: 'bar',
        category: 'device.name',
        value: 'mean',
        low: 'ci_low',
        high: 'ci_high',
        levels: ['color'],
      }),
      tree,
      ctx,
    )
    const option = chart!.option
    expect(option.xAxis).toMatchObject({ type: 'category', data: ['a', 'b'] })
    // Bars start at zero.
    expect(option.yAxis).toMatchObject({ name: 'mean of load_time (ms)', scale: false })
    const [h264, h264Errors, av1] = series(option)
    expect(h264).toMatchObject({
      type: 'bar',
      name: 'param.codec: h264',
      color: '#c1',
      // [category, value as drawn, n, n_no_value, value]
      data: [
        [0, 10, null, null, 10],
        [1, null, null, null, null],
      ],
    })
    // No value has no bar and no error bar.
    expect(h264Errors).toMatchObject({ type: 'custom', data: [[0, 9, 11]] })
    expect(av1).toMatchObject({ name: 'param.codec: av1', color: '#c2' })
    expect(chart!.skipped.noValue).toBe(1)
    // Hiding a bar would leave the error bars at the old places.
    expect(option.legend).toMatchObject({ show: true, selectedMode: false })
  })

  it('keep a value a log scale cannot show, without its error bar', () => {
    const [chart] = buildCharts(
      viz({
        type: 'bar',
        category: 'device.name',
        value: 'mean',
        low: 'ci_low',
        high: 'ci_high',
        axes: { value: { log: true } },
      }),
      frames(f('h264', [['a', 0, -1, 1], ['b', 5, 4, 6]])),
      ctx,
    )
    const [bars, errors] = series(chart!.option)
    expect(bars!.data).toEqual([
      [0, null, null, null, 0],
      [1, 5, null, null, 5],
    ])
    expect(errors!.data).toEqual([[1, 4, 6]])
    expect(chart!.skipped).toEqual({ ...none, noValue: 0, missing: 0, offScale: 1 })
  })

  it('start at zero and reach the error bars in a range panels share', () => {
    const tree = groups(
      group({ 'param.codec': 'h264' }, frames(f('h264', [['a', 100, 95, 130]]))),
      group({ 'param.codec': 'av1' }, frames(f('av1', [['a', 120, 110, 125]]))),
    )
    const charts = buildCharts(
      viz({
        type: 'bar',
        category: 'device.name',
        value: 'mean',
        low: 'ci_low',
        high: 'ci_high',
      }),
      tree,
      ctx,
    )
    expect(charts).toHaveLength(2)
    for (const c of charts) {
      expect(c.option.yAxis).toMatchObject({ min: 0, max: 130 })
    }
  })

  it('count error bars a log scale cannot show', () => {
    const [chart] = buildCharts(
      viz({
        type: 'bar',
        category: 'device.name',
        value: 'mean',
        low: 'ci_low',
        high: 'ci_high',
        axes: { value: { log: true } },
      }),
      frames(f('h264', [['a', 5, 0, 10], ['b', 5, 4, 6]])),
      ctx,
    )
    const [, errors] = series(chart!.option)
    expect(errors!.data).toEqual([[1, 4, 6]])
    expect(chart!.skipped).toEqual({ ...none, offScaleRange: 1 })
  })

  it('leave error bars of bars without a value out of a range panels share', () => {
    const tree = groups(
      group({ 'param.codec': 'h264' }, frames(f('h264', [['a', 100, 95, 105]]))),
      group({ 'param.codec': 'av1' }, frames(f('av1', [['a', null, 1000, 5000]]))),
    )
    const charts = buildCharts(
      viz({
        type: 'bar',
        category: 'device.name',
        value: 'mean',
        low: 'ci_low',
        high: 'ci_high',
      }),
      tree,
      ctx,
    )
    for (const c of charts) {
      expect(c.option.yAxis).toMatchObject({ min: 0, max: 106 })
    }
  })

  it('place error bars at the center of their bar', () => {
    expect(barOffset(100, 0, 1)).toBeCloseTo(0)
    expect(barOffset(100, 0, 2)).toBeLessThan(0)
    expect(barOffset(100, 1, 2)).toBeCloseTo(-barOffset(100, 0, 2))
  })

  it('make a number a category', () => {
    const g = frame({}, ['y'], [[1], [2]], [{ 'param.w': 10 }, { 'param.w': '10' }])
    const [chart] = buildCharts(
      viz({ type: 'bar', category: 'param.w', value: 'y' }),
      frames(g),
      ctx,
    )
    // 10 and "10" are two categories that read the same.
    expect(chart!.option.xAxis).toMatchObject({ type: 'category', data: ['10', '10'] })
  })
})
