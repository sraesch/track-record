import { describe, expect, it } from 'vitest'
import type { ChartOption, LineSeriesOption } from '../echarts'
import { niceRange, noneSkipped } from './axes'
import { buildCharts } from './build'
import { annotationMarks, changes, counts, symbolSizes } from './line'
import { layoutPanels } from './layout'
import { axisInfo } from './axes'
import { ctx, frame, frames, group, groups, trendFrame, viz } from './testData'


const none = noneSkipped()
const series = (option: ChartOption) =>
  [option.series ?? []].flat() as LineSeriesOption[]

const trend = viz({
  type: 'line',
  x: 'run.started_at',
  y: 'mean',
  marks: ['sut.id'],
})

const day = (d: number) => Date.UTC(2026, 10, d, 10)

/** Calls the tooltip formatter of an option with ECharts' params. */
function tooltip(option: ChartOption, params: unknown[]): string {
  const tip = [option.tooltip].flat()[0] as {
    formatter: (p: unknown) => string
  }
  return tip.formatter(params)
}

describe('line charts', () => {
  it('draw a line per frame over time, with a gap for no value', () => {
    const [chart] = buildCharts(
      trend,
      frames(
        trendFrame('pixel-8', [1500, null, 1250]),
        trendFrame('mac', [900, 950, 1000]),
      ),
      ctx,
    )
    const option = chart!.option
    expect(option.xAxis).toMatchObject({ type: 'time', name: 'run.started_at' })
    // The unit is the one the server converted to; the metric names the axis.
    expect(option.yAxis).toMatchObject({
      type: 'value',
      name: 'mean of load_time (ms)',
    })
    const lines = series(option).filter((s) =>
      String(s.id).startsWith('line:'),
    )
    expect(lines.map((s) => [s.name, s.color])).toEqual([
      ['device.name: pixel-8', '#c1'],
      ['device.name: mac', '#c2'],
    ])
    // [x, y as drawn, n, n_no_value, y, unit of x]
    expect(lines[0]!.data).toEqual([
      [day(1), 1500, 3, 0, 1500, -1],
      [day(2), null, 0, 3, null, -1],
      [day(3), 1250, 3, 0, 1250, -1],
    ])
    expect(lines[0]!.connectNulls).toBe(false)
    expect(chart!.skipped).toEqual({ ...none, noValue: 1, missing: 0, offScale: 0 })
    expect(chart!.label).toBe(
      'Line chart of mean of load_time (ms) over run.started_at; 2 series',
    )
  })

  it('keep a dot for an isolated point on a long line', () => {
    const values = Array.from({ length: 100 }, (_, i) =>
      i === 50 ? 7 : i > 40 && i < 60 ? null : i,
    )
    const long = frame(
      {},
      ['mean:ms'],
      values.map((v) => [v]),
      values.map((_, i) => ({
        'run.started_at': new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString(),
      })),
    )
    const [chart] = buildCharts(trend, frames(long), ctx)
    const line = series(chart!.option).find((s) => String(s.id).startsWith('line:'))!
    expect(line.showSymbol).toBe(true)
    const size = line.symbolSize as (v: unknown, p: { dataIndex: number }) => number
    // Between two points without a value: no segment, so a dot.
    expect(size(null, { dataIndex: 50 })).toBe(5)
    // Inside the line: no dot on more than 60 points.
    expect(size(null, { dataIndex: 10 })).toBe(0)
    expect(size(null, { dataIndex: 45 })).toBe(0)
    // On short lines every point with a value has one.
    const all = symbolSizes([[0, 1], [1, null], [2, 3]], true)
    expect([0, 1, 2].map((i) => all(null, { dataIndex: i }))).toEqual([5, 0, 5])
  })

  it('show no value and the counts of a point in the tooltip', () => {
    const [chart] = buildCharts(
      trend,
      frames(trendFrame('pixel-8', [1500, null])),
      ctx,
    )
    const html = tooltip(chart!.option, [
      {
        seriesId: 'line:0',
        seriesName: 'a',
        marker: '<i>m</i>',
        value: [day(1), 1500, 3, 0, 1500, -1],
      },
      {
        seriesId: 'line:0',
        seriesName: 'b<i>',
        value: [day(1), null, 0, 3, null, -1],
      },
      { seriesId: 'band-low:0', seriesName: 'a', value: [0, 1] },
    ])
    expect(html).toContain('1,500 ms (n = 3, no value: 0)')
    expect(html).toContain('no value (n = 0, no value: 3)')
    // Text is escaped, the marker of ECharts is kept, bands are left out.
    expect(html).toContain('b&lt;i&gt;')
    expect(html).toContain('<i>m</i>a: ')
    expect(html.match(/<b>/g)).toHaveLength(2)
  })

  it('read the counts of a match input for its columns', () => {
    const f = frame(
      {},
      ['a.mean:ms', 'a.n', 'a.n_no_value', 'n'],
      [[1500, 3, 1, 9]],
    )
    expect(counts(f, 0, 'a.mean')).toEqual({ n: 3, noValue: 1 })
    // A column of its own reads the frame's counts.
    expect(counts(f, 0, 'mean')).toEqual({ n: 9, noValue: null })
    // One computed from the first input reads that input's.
    const relative = frame({}, ['relative', 'a.n', 'a.n_no_value'], [[1.2, 3, 1]])
    expect(counts(relative, 0, 'relative')).toEqual({ n: 3, noValue: 1 })
  })

  it('show a computed value without a value as not computable', () => {
    const [chart] = buildCharts(
      { ...viz({ type: 'line', x: 'run.started_at', y: 'relative' }), computed: ['relative'] },
      frames(
        frame({}, ['relative', 'a.n', 'a.n_no_value'], [[null, 3, 0]], [
          { 'run.started_at': '2026-11-01T10:00:00Z' },
        ]),
      ),
      ctx,
    )
    const html = tooltip(chart!.option, [
      { seriesId: 'line:0', seriesName: '', value: [day(1), null, 3, 0, null, -1] },
    ])
    expect(html).toContain('not computable')
  })

  it('mark the annotations of runs and times on the line', () => {
    const line = viz({ type: 'line', x: 'run.started_at', y: 'mean' })
    const tree = frames(trendFrame('pixel-8', [1500, 1400, 1300]))
    const annotation = (fields: Record<string, unknown>) =>
      ({
        id: String(Math.random()),
        body: 'note',
        created_at: '2026-11-05T00:00:00Z',
        updated_at: '2026-11-05T00:00:00Z',
        run_id: null,
        test_case_id: null,
        occurred_at: null,
        ...fields,
      }) as never
    const notes = [
      annotation({ run_id: 'r2', body: 'driver {x}' }),
      annotation({ occurred_at: '2026-11-03T12:00:00Z' }),
      annotation({ test_case_id: 4 }),
      annotation({ run_id: 'elsewhere' }),
    ]
    const [panel] = layoutPanels(tree, line.levels, ctx)
    const x = axisInfo(tree.frames!, 'run.started_at', { log: false, shared: false, t: ctx.t })
    const marks = annotationMarks(panel!, line, x, notes)
    expect(marks.map((m) => m.at)).toEqual([day(2), Date.UTC(2026, 10, 3, 12)])

    const [chart] = buildCharts(line, tree, { ...ctx, annotations: notes })
    const drawn = series(chart!.option).find((s) => s.id === 'annotations')!
    expect(drawn.data).toEqual([])
    const label = (drawn.markLine!.data![0] as { label: { formatter: () => string } }).label
    expect(label.formatter()).toBe('driver {x}')
  })

  it('show a value without a unit without one, beside one with a unit', () => {
    const withUnit = frame({ 'device.name': 'a' }, ['x:s', 'y'], [[1, 10]])
    const without = frame({ 'device.name': 'b' }, ['x', 'y'], [[2, 20]])
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y' }),
      frames(withUnit, without),
      ctx,
    )
    const data = series(chart!.option).map((s) => (s.data as number[][])[0]![5])
    // The index of the unit, '' for none.
    expect(data).toEqual([0, 1])
    const html = tooltip(chart!.option, [
      { seriesId: 'band-low:1', seriesName: 'b', value: [2, 1] },
      { seriesId: 'line:1', seriesName: 'b', value: [2, 20, null, null, 20, 1] },
    ])
    expect(html).toMatch(/^<div>2<\/div>/)
  })

  it('band the range that panels share around low and high', () => {
    const f = (device: string, row: number[]) =>
      group(
        { 'device.name': device },
        frames(frame({}, ['x', 'y', 'lo', 'hi'], [row])),
      )
    const charts = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y', low: 'lo', high: 'hi' }),
      groups(f('a', [1, 10, 5, 35]), f('b', [2, 20, 15, 25])),
      ctx,
    )
    for (const c of charts) {
      expect(c.option.yAxis).toMatchObject({ min: 0, max: 40 })
    }
  })

  it('count band points a log scale cannot show', () => {
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y', low: 'lo', high: 'hi', axes: { y: { log: true } } }),
      frames(frame({}, ['x', 'y', 'lo', 'hi'], [[1, 10, 5, 15], [2, 10, 0, 20]])),
      ctx,
    )
    const low = series(chart!.option).find((s) => s.id === 'band-low:0')!
    expect(low.data).toEqual([[1, 5], [2, null]])
    expect(chart!.skipped).toEqual({ ...none, offScaleRange: 1 })
  })

  it('leave bands a log scale cannot show out of a range panels share', () => {
    const f = (device: string, row: number[]) =>
      group(
        { 'device.name': device },
        frames(frame({}, ['x', 'y', 'lo', 'hi'], [row])),
      )
    const charts = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y', low: 'lo', high: 'hi', axes: { y: { log: true } } }),
      groups(f('a', [1, 10, 5, 20]), f('b', [2, 20, 0, 5000])),
      ctx,
    )
    for (const c of charts) {
      expect(c.option.yAxis).toMatchObject({ min: 1, max: 100 })
    }
  })

  it('leave points without a place on x out of a range panels share', () => {
    const f = (device: string, rows: (number | null)[][], points: Record<string, number>[]) =>
      group(
        { 'device.name': device },
        frames(frame({}, ['y'], rows, points)),
      )
    const charts = buildCharts(
      viz({ type: 'line', x: 'param.w', y: 'y' }),
      groups(
        f('a', [[10], [10000]], [{ 'param.w': 1 }, {}]),
        f('b', [[20]], [{ 'param.w': 2 }]),
      ),
      ctx,
    )
    for (const c of charts) {
      expect(c.option.yAxis).toMatchObject({ min: 10, max: 20 })
    }
  })

  it('mark where a chosen attribute changes from one point to the next', () => {
    const f = trendFrame('pixel-8', [1, 2, 3])
    expect(changes(f, ['sut.id'])).toEqual([{ index: 2, names: ['sut.id'] }])
    const [chart] = buildCharts(trend, frames(f), ctx)
    const [mark] = series(chart!.option)[0]!.markLine!.data as {
      xAxis: number
      label: { formatter: () => string }
    }[]
    expect(mark!.xAxis).toBe(day(3))
    // A function: ECharts would read braces in a text as a template.
    expect(mark!.label.formatter()).toBe('sut.id changed')
  })

  it('draw a band between low and high under the line', () => {
    const f = frame(
      { metric: 'fps' },
      ['x:s', 'y:fps', 'p5:fps', 'p95:fps'],
      [
        [0, 30, 20, 40],
        [1, 31, null, 41],
      ],
    )
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y', low: 'p5', high: 'p95' }),
      frames(f),
      ctx,
    )
    const [line, low, high] = series(chart!.option)
    expect(line!.id).toBe('line:0')
    expect(low).toMatchObject({
      id: 'band-low:0',
      stack: 'band:0',
      data: [
        [0, 20],
        [1, null],
      ],
    })
    expect(high).toMatchObject({
      id: 'band-high:0',
      stack: 'band:0',
      data: [
        [0, 20],
        [1, null],
      ],
      areaStyle: { color: '#c1' },
    })
    expect(chart!.option.xAxis).toMatchObject({ type: 'value', name: 'x (s)' })
    const timed = {
      ...f,
      columns: f.columns.map((c) =>
        c.name === 'x' ? { ...c, dimension: 'time' } : c,
      ),
    }
    const [again] = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y' }),
      frames(timed),
      ctx,
    )
    expect(again!.option.xAxis).toMatchObject({ name: 'time (s)' })
    expect(chart!.option.yAxis).toMatchObject({ name: 'fps (fps)' })
  })

  it('keep values a log scale cannot show apart from no value', () => {
    const f = frame({}, ['x', 'mean:ms'], [[1, 10], [2, 0], [3, 100]])
    const [chart] = buildCharts(
      // The axis is named by its role, whatever column it shows.
      viz({ type: 'line', x: 'x', y: 'mean', axes: { y: { log: true } } }),
      frames(f),
      ctx,
    )
    expect(chart!.option.yAxis).toMatchObject({ type: 'log' })
    const data = series(chart!.option)[0]!.data as unknown[][]
    // Not drawn, but the tooltip keeps the value: 0 is not no value.
    expect(data[1]).toEqual([2, null, null, null, 0, 0])
    expect(chart!.skipped).toEqual({ ...none, noValue: 0, missing: 0, offScale: 1 })
    const html = tooltip(chart!.option, [
      { seriesId: 'line:0', seriesName: '', value: data[1] },
    ])
    expect(html).toContain('<b>0 ms</b>')
  })

  it('count points without a place on x', () => {
    const f = frame({}, ['y'], [[1], [2]], [
      { 'run.started_at': '2026-11-01T10:00:00Z' },
      {},
    ])
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'run.started_at', y: 'y' }),
      frames(f),
      ctx,
    )
    expect(series(chart!.option)[0]!.data).toHaveLength(1)
    expect(chart!.skipped).toEqual({ ...none, noValue: 0, missing: 1, offScale: 0 })
  })

  it('name every unit of an axis and show each value in its own', () => {
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y' }),
      frames(
        frame({ metric: 'load_time' }, ['x', 'y:s'], [[1, 2]]),
        frame({ metric: 'fps' }, ['x', 'y:fps'], [[1, 60]]),
      ),
      ctx,
    )
    // The metrics differ, so the axis is named by its column.
    expect(chart!.option.yAxis).toMatchObject({ name: 'y (s, fps)' })
    const html = tooltip(chart!.option, [
      { seriesId: 'line:0', seriesName: 'a', value: [1, 2, null, null, 2, -1] },
      { seriesId: 'line:1', seriesName: 'b', value: [1, 60, null, null, 60, -1] },
    ])
    expect(html).toContain('a: <b>2 s</b>')
    expect(html).toContain('b: <b>60 fps</b>')
  })

  it('give each panel a chart, with colors and ranges they share', () => {
    const tree = groups(
      group(
        { 'device.name': 'a' },
        groups(
          group(
            { 'param.codec': 'h264' },
            frames(frame({}, ['x', 'y'], [[1, 10]])),
          ),
          group(
            { 'param.codec': 'av1' },
            frames(frame({}, ['x', 'y'], [[2, 20]])),
          ),
        ),
      ),
      group(
        { 'device.name': 'b' },
        groups(
          group(
            { 'param.codec': 'av1' },
            frames(frame({}, ['x', 'y'], [[5, 50]])),
          ),
        ),
      ),
    )
    const charts = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y' }),
      tree,
      ctx,
    )
    expect(charts.map((c) => c.title)).toEqual([
      'device.name: a',
      'device.name: b',
    ])
    expect(series(charts[1]!.option)[0]).toMatchObject({
      name: 'param.codec: av1',
      color: '#c2',
    })
    // On round numbers, so that ticks meet the ends.
    for (const c of charts) {
      expect(c.option.xAxis).toMatchObject({ min: 1, max: 5 })
      expect(c.option.yAxis).toMatchObject({ min: 10, max: 50 })
    }
    expect(niceRange(900, 1700, false)).toEqual([800, 1800])
    expect(niceRange(0.3, 7, true)).toEqual([0.1, 10])
    expect(charts[0]!.label).toContain('device.name: a')
  })

  it('keep the categories of an attribute in the order they appear', () => {
    const f = frame({}, ['y'], [[1], [2], [3]], [
      { 'param.codec': 'vp9' },
      { 'param.codec': 'av1' },
      { 'param.codec': 'vp9' },
    ])
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'param.codec', y: 'y' }),
      frames(f),
      ctx,
    )
    expect(chart!.option.xAxis).toMatchObject({
      type: 'category',
      data: ['vp9', 'av1'],
    })
    expect(
      (series(chart!.option)[0]!.data as unknown[][]).map((d) => d.slice(0, 2)),
    ).toEqual([
      [0, 1],
      [1, 2],
      [0, 3],
    ])
  })
})
