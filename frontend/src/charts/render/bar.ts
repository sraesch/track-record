// The bar chart (ADR 0022, "Visualizations"; FR-24): one bar per point on
// a category axis, frames side by side, with optional error bars from
// `low` to `high`. A point without a value has no bar and says so in the
// tooltip of its category.
import type {
  BarSeriesOption,
  ChartOption,
  CustomSeriesOption,
} from '../echarts'
import {
  type AxisInfo,
  baseOption,
  echartsAxis,
  formatPosition,
  position,
  seriesColor,
} from './axes'
import { type ChartFrame, columnValue } from './data'
import { type RenderContext, pointText, tooltipHtml } from './labels'
import type { Panel } from './layout'
import type { PanelOption } from './line'
import type { Bar } from './spec'

/** Space between categories and between the bars of one, ECharts' way. */
const categoryGap = 0.3
const barGap = 0.1

function counts(frame: ChartFrame, i: number) {
  const has = (name: string) => frame.columns.some((c) => c.name === name)
  return {
    n: has('n') ? columnValue(frame, i, 'n') : null,
    noValue: has('n_no_value') ? columnValue(frame, i, 'n_no_value') : null,
  }
}

/** The center of bar `j` of `k` in a category `width` wide, from its middle. */
export function barOffset(width: number, j: number, k: number): number {
  const usable = width * (1 - categoryGap)
  const bar = usable / (k + barGap * (k - 1))
  return -usable / 2 + j * bar * (1 + barGap) + bar / 2
}

export function barOption(
  panel: Panel,
  viz: Bar,
  axes: { category: AxisInfo; value: AxisInfo },
  { colors, t }: RenderContext,
): PanelOption {
  let noValue = 0
  const k = panel.series.length
  const series: (BarSeriesOption | CustomSeriesOption)[] = []
  // [category, value, n, n_no_value] per point; a missing value as null.
  panel.series.forEach((s, j) => {
    const frame = s.frame
    const color = seriesColor(colors, s.colorIndex)
    const data: (number | null)[][] = []
    const errors: number[][] = []
    for (let i = 0; i < frame.points.length; i++) {
      const c = position(axes.category, frame, i, viz.category)
      if (c === null) continue
      let v = columnValue(frame, i, viz.value)
      if (v === null) noValue += 1
      if (v !== null && axes.value.log && v <= 0) v = null
      const n = counts(frame, i)
      data.push([c, v, n.n, n.noValue])
      // Errors belong to a bar: none where the value has none.
      if (viz.low && viz.high && v !== null) {
        const lo = columnValue(frame, i, viz.low)
        const hi = columnValue(frame, i, viz.high)
        if (lo !== null && hi !== null) errors.push([c, lo, hi])
      }
    }
    series.push({
      type: 'bar',
      id: `bar:${j}`,
      name: s.name,
      data,
      encode: { x: 0, y: 1 },
      color,
      barGap: `${barGap * 100}%`,
      barCategoryGap: `${categoryGap * 100}%`,
      emphasis: { focus: 'series' },
    })
    if (errors.length > 0) {
      series.push({
        type: 'custom',
        id: `error:${j}`,
        name: s.name,
        data: errors,
        encode: { x: 0, y: [1, 2] },
        silent: true,
        z: 3,
        renderItem: (_params, api) => {
          const category = Number(api.value(0))
          const size = api.size?.([1, 0])
          const width = Array.isArray(size) ? size[0] : size
          const dx = barOffset(width ?? 0, j, k)
          const low = api.coord([category, Number(api.value(1))])
          const high = api.coord([category, Number(api.value(2))])
          const x = low[0]! + dx
          const cap = 4
          const style = { stroke: colors.text, lineWidth: 1 }
          return {
            type: 'group',
            children: [
              {
                type: 'line',
                shape: { x1: x, y1: low[1], x2: x, y2: high[1] },
                style,
              },
              {
                type: 'line',
                shape: { x1: x - cap, y1: low[1], x2: x + cap, y2: low[1] },
                style,
              },
              {
                type: 'line',
                shape: { x1: x - cap, y1: high[1], x2: x + cap, y2: high[1] },
                style,
              },
            ],
          }
        },
      })
    }
  })
  const names = new Set(panel.series.map((s) => s.name))
  const base = baseOption(colors, names.size > 1 || [...names][0] !== '')
  const option: ChartOption = {
    ...base,
    tooltip: {
      ...base.tooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const list = [params].flat()
        const first = list[0]
        if (!first) return ''
        const header = formatPosition(
          axes.category,
          Number((first.value as unknown[])[0]),
          t,
        )
        const lines = list
          .filter((p) => String(p.seriesId).startsWith('bar:'))
          .map((p) => {
            const [, v, n, nNo] = p.value as (number | null)[]
            return {
              color: String(p.color),
              name: p.seriesName ?? '',
              value: pointText(
                v ?? null,
                axes.value.unit,
                { n: n ?? null, noValue: nNo ?? null },
                t,
              ),
            }
          })
        return tooltipHtml(header, lines)
      },
    },
    xAxis: echartsAxis(axes.category, colors, 'x'),
    yAxis: echartsAxis(axes.value, colors, 'y', { zero: true }),
    series,
  }
  return { option, noValue }
}
