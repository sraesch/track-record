import { describe, expect, it } from 'vitest'
import type { BoxplotSeriesOption, ChartOption } from '../echarts'
import { noneSkipped } from './axes'
import { buildCharts } from './build'
import { boxStats, percentileSorted } from './stats'
import { ctx, frame, frames, group, groups, viz } from './testData'


const none = noneSkipped()
const series = (option: ChartOption) =>
  [option.series ?? []].flat() as BoxplotSeriesOption[]

describe('box statistics', () => {
  it('interpolate percentiles linearly and count no value', () => {
    expect(percentileSorted([1, 2, 3, 4], 50)).toBe(2.5)
    expect(percentileSorted([1, 2, 3, 4], 25)).toBe(1.75)
    expect(percentileSorted([], 50)).toBeNull()
    expect(boxStats([4, null, 1, 3, 2])).toEqual({
      box: { min: 1, q1: 1.75, median: 2.5, q3: 3.25, max: 4 },
      n: 4,
      noValue: 1,
    })
    expect(boxStats([null])).toEqual({ box: null, n: 0, noValue: 1 })
  })
})

describe('box plots', () => {
  it('draw a box per frame with its counts', () => {
    const f = (device: string, ys: (number | null)[]) =>
      frame({ 'device.name': device }, ['y:s'], ys.map((y) => [y]))
    const [chart] = buildCharts(
      viz({ type: 'box', category: 'device.name', value: 'y', axes: { value: { log: true } } }),
      frames(f('a', [1, 2, 3, 4, null]), f('b', [null])),
      ctx,
    )
    expect(chart!.option.xAxis).toMatchObject({ type: 'category', data: ['a', 'b'] })
    expect(chart!.option.yAxis).toMatchObject({ type: 'log', name: 'y (s)' })
    // Without a color level, every frame is a box of one series, centered
    // in its category; without values there is no box, and the note
    // counts it.
    const [boxes, ...others] = series(chart!.option)
    expect(others).toEqual([])
    expect(boxes!.data).toEqual([
      {
        name: 'device.name: a',
        unit: 's',
        value: [0, 1, 1.75, 2.5, 3.25, 4, 4, 1],
        itemStyle: { color: 'transparent', borderColor: '#c1', borderWidth: 1.5 },
      },
    ])
    expect(chart!.skipped.noValue).toBe(2)
    const tip = [chart!.option.tooltip].flat()[0] as { formatter: (p: unknown) => string }
    const html = tip.formatter({
      name: 'device.name: a',
      value: [0, 1, 1.75, 2.5, 3.25, 4, 4, 1],
      data: { unit: 's' },
    })
    expect(html).toContain('a, device.name: a')
    expect(html).toContain('Median: <b>2.5 s</b>')
    expect(html).toContain('No value: <b>1</b>')
  })

  it('count a box a log scale cannot show instead of drawing it', () => {
    const [chart] = buildCharts(
      viz({ type: 'box', category: 'device.name', value: 'y', axes: { value: { log: true } } }),
      frames(frame({ 'device.name': 'a' }, ['y'], [[0], [2], [null]])),
      ctx,
    )
    expect(series(chart!.option)[0]!.data).toEqual([])
    expect(chart!.skipped).toEqual({ ...none, noValue: 1, offScaleBox: 1 })
  })

  it('leave boxes a log scale cannot show out of a range panels share', () => {
    const f = (run: string, ys: number[]) =>
      group(
        { 'run.id': run },
        frames(frame({ 'device.name': 'a' }, ['y'], ys.map((y) => [y]))),
      )
    const charts = buildCharts(
      viz({ type: 'box', category: 'device.name', value: 'y', axes: { value: { log: true } } }),
      groups(f('r1', [2, 50]), f('r2', [0, 5000])),
      ctx,
    )
    for (const c of charts) {
      expect(c.option.yAxis).toMatchObject({ min: 1, max: 100 })
    }
  })

  it('set boxes of one category side by side, not on top of each other', () => {
    const f = (run: string, device: string) =>
      frame({ 'device.name': device, 'run.id': run }, ['y'], [[1], [2]])
    const [chart] = buildCharts(
      viz({ type: 'box', category: 'device.name', value: 'y' }),
      frames(f('r1', 'a'), f('r2', 'a'), f('r3', 'b')),
      ctx,
    )
    const all = series(chart!.option)
    expect(all.map((s) => s.name)).toEqual(['', ''])
    expect(
      all.map((s) => (s.data as { name: string; value: number[] }[]).map((d) => [d.name, d.value[0]])),
    ).toEqual([
      [
        ['device.name: a, run.id: r1', 0],
        ['device.name: b, run.id: r3', 1],
      ],
      [['device.name: a, run.id: r2', 0]],
    ])
  })

  it('set the boxes of color groups side by side', () => {
    const f = (codec: string, device: string) =>
      frame({ 'device.name': device, 'param.codec': codec }, ['y'], [[1], [2]])
    const [chart] = buildCharts(
      viz({ type: 'box', category: 'device.name', value: 'y', levels: ['color'] }),
      groups(
        group({ 'param.codec': 'h264' }, frames(f('h264', 'a'), f('h264', 'b'))),
        group({ 'param.codec': 'av1' }, frames(f('av1', 'a'))),
      ),
      ctx,
    )
    expect(series(chart!.option).map((s) => [s.name, s.data?.length])).toEqual([
      ['param.codec: h264', 2],
      ['param.codec: av1', 1],
    ])
  })
})
