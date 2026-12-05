// The bar chart (docs/rest/chart-spec.md, "Visualizations"; FR-24): one bar per
// point on a category axis, frames side by side, with optional error bars from
// `low` to `high`. A point without a value has no bar and says so in the
// tooltip of its category; one that a log scale cannot show gives its value.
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
  noneSkipped,
  place,
  seriesColor,
} from './axes'
import { columnValue } from './data'
import { type RenderContext, pointText, tooltipHtml } from './labels'
import type { Panel } from './layout'
import { type PanelOption, columnUnit, counts } from './line'
import type { Bar } from './spec'

/** Space between categories and between the bars of one, ECharts' way. */
const categoryGap = 0.3
const barGap = 0.1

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
  const skipped = noneSkipped()
  const k = panel.series.length
  const series: (BarSeriesOption | CustomSeriesOption)[] = []
  // The unit of the value of each bar series, for its tooltip.
  const units: string[] = []
  // [category, value as drawn, n, n_no_value, value] per point: drawn as
  // no value where it has none, or where a log scale cannot show it.
  panel.series.forEach((s, j) => {
    const frame = s.frame
    const color = seriesColor(colors, s.colorIndex)
    units.push(columnUnit(frame, viz.value))
    const data: (number | null)[][] = []
    const errors: number[][] = []
    for (let i = 0; i < frame.points.length; i++) {
      const c = place(axes.category, frame, i, viz.category)
      if (c.at === null) {
        skipped[c.why] += 1
        continue
      }
      const v = columnValue(frame, i, viz.value)
      let drawn = v
      if (v === null) {
        skipped.noValue += 1
      } else if (axes.value.log && v <= 0) {
        skipped.offScale += 1
        drawn = null
      }
      const n = counts(frame, i, viz.value)
      data.push([c.at, drawn, n.n, n.noValue, v])
      // Errors belong to a bar: none where it has none, and none that a
      // log scale cannot show.
      if (viz.low && viz.high && drawn !== null) {
        const lo = columnValue(frame, i, viz.low)
        const hi = columnValue(frame, i, viz.high)
        if (lo !== null && hi !== null) {
          if (axes.value.log && lo <= 0) skipped.offScaleRange += 1
          else errors.push([c.at, lo, hi])
        }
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
  // The error bars sit at the offsets of all k bars: hiding a bar from the
  // legend would lay the others out again, but not their error bars. With
  // error bars the legend only names the colors.
  const hasErrors = series.some((s) => s.type === 'custom')
  const option: ChartOption = {
    ...base,
    legend: hasErrors ? { ...base.legend, selectedMode: false } : base.legend,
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
            const [, , n, nNo, v] = p.value as (number | null)[]
            const j = Number(String(p.seriesId).slice('bar:'.length))
            return {
              marker: typeof p.marker === 'string' ? p.marker : undefined,
              name: p.seriesName ?? '',
              value: pointText(
                v ?? null,
                units[j] ?? axes.value.unit,
                { n: n ?? null, noValue: nNo ?? null },
                t,
                viz.computed?.includes(viz.value) ?? false,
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
  return { option, skipped }
}
