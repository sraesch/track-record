// The box plot (ADR 0022, "Visualizations"; FR-24): one box per frame,
// from the values of its points: minimum, quartiles, median and maximum.
// Points without a value are counted, not drawn (FR-12a); the tooltip
// states both counts. A box with values of 0 or below has no place on a
// log scale and is counted instead.
import type { BoxplotSeriesOption, ChartOption } from '../echarts'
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
import { type RenderContext, formatValue, tooltipHtml } from './labels'
import type { Panel } from './layout'
import { type PanelOption, columnUnit } from './line'
import type { Box } from './spec'
import { boxStats } from './stats'

type BoxItem = {
  name: string
  /** The unit of the frame's values, for the tooltip. */
  unit: string
  value: number[]
  itemStyle: { color: string; borderColor: string; borderWidth: number }
}

export function boxOption(
  panel: Panel,
  viz: Box,
  axes: { category: AxisInfo; value: AxisInfo },
  { colors, t }: RenderContext,
): PanelOption {
  const skipped = noneSkipped()
  // Boxes of different series stand side by side in a category. Only color
  // groups make series of their own; without them, every frame is a box of
  // one series, in its own color, centered in its category.
  const groups = new Map<string, { name: string; color: string; data: BoxItem[] }>()
  for (const s of panel.series) {
    const frame = s.frame
    const values = frame.points.map((_, i) => columnValue(frame, i, viz.value))
    const stats = boxStats(values)
    skipped.noValue += stats.noValue
    const key = panel.byColor ? s.name : ''
    let group = groups.get(key)
    if (!group) {
      group = { name: key, color: seriesColor(colors, s.colorIndex), data: [] }
      groups.set(key, group)
    }
    // A box belongs to the category of its frame: of its first point.
    const category = place(axes.category, frame, 0, viz.category)
    if (!stats.box) continue
    if (category.at === null) {
      skipped[category.why] += stats.n
      continue
    }
    const b = stats.box
    if (axes.value.log && b.min <= 0) {
      skipped.offScale += stats.n
      continue
    }
    const color = seriesColor(colors, s.colorIndex)
    group.data.push({
      name: s.name,
      unit: columnUnit(frame, viz.value),
      value: [category.at, b.min, b.q1, b.median, b.q3, b.max, stats.n, stats.noValue],
      itemStyle: { color: 'transparent', borderColor: color, borderWidth: 1.5 },
    })
  }
  const series: BoxplotSeriesOption[] = [...groups.values()].map((g) => ({
    type: 'boxplot',
    name: g.name,
    data: g.data,
    encode: { x: 0, y: [1, 2, 3, 4, 5] },
    color: g.color,
    emphasis: { focus: 'series' },
  }))
  const base = baseOption(colors, panel.byColor)
  const option: ChartOption = {
    ...base,
    tooltip: {
      ...base.tooltip,
      trigger: 'item',
      formatter: (params) => {
        const p = [params].flat()[0]
        if (!p) return ''
        const [c, min, q1, median, q3, max, n, nNo] = p.value as number[]
        const unit = (p.data as BoxItem).unit
        const value = (v: number | undefined) => formatValue(v, unit, t)
        return tooltipHtml(
          [formatPosition(axes.category, c!, t), p.name]
            .filter(Boolean)
            .join(t('charts.keySeparator')),
          [
            { name: t('charts.box.max'), value: value(max) },
            { name: t('charts.box.q3'), value: value(q3) },
            { name: t('charts.box.median'), value: value(median) },
            { name: t('charts.box.q1'), value: value(q1) },
            { name: t('charts.box.min'), value: value(min) },
            { name: t('charts.box.n'), value: String(n) },
            { name: t('charts.box.noValue'), value: String(nNo) },
          ],
        )
      },
    },
    xAxis: echartsAxis(axes.category, colors, 'x'),
    yAxis: echartsAxis(axes.value, colors, 'y'),
    series,
  }
  return { option, skipped }
}
