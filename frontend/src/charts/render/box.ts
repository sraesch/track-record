// The box plot (docs/rest/chart-spec.md, "Visualizations"; FR-24): one box per
// frame, from the values of its points: minimum, quartiles, median and maximum.
// Points without a value are counted, not drawn (FR-12a); the tooltip states
// both counts. A box with values of 0 or below has no place on a log scale and
// is counted instead.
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
import { type ChartFrame, columnValue } from './data'
import { type RenderContext, formatValue, tooltipHtml } from './labels'
import type { Panel } from './layout'
import { type PanelOption, columnUnit } from './line'
import type { Box } from './spec'
import { boxStats } from './stats'

/**
 * The box of a frame and its place: the category of the frame's first
 * point. `shown` holds where the chart draws it: with values, a place and,
 * on a log scale, no value of 0 or below.
 */
export function frameBox(
  frame: ChartFrame,
  viz: Box,
  category: AxisInfo,
  log: boolean,
) {
  const stats = boxStats(
    frame.points.map((_, i) => columnValue(frame, i, viz.value)),
  )
  const at = place(category, frame, 0, viz.category)
  const offScale = log && stats.box !== null && stats.box.min <= 0
  return { stats, at, offScale, shown: stats.box !== null && at.at !== null && !offScale }
}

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
  // Boxes of different series stand side by side in a category, as ECharts
  // lays out boxplot series. A series is a color group (without color
  // groups, all frames are one), split where several of its frames have
  // the same category: the n-th box of a category goes into the n-th
  // series of its group, so no box hides another.
  const groups = new Map<string, { name: string; color: string; data: BoxItem[] }>()
  const group = (name: string, slot: number, colorIndex: number) => {
    const key = JSON.stringify([name, slot])
    let found = groups.get(key)
    if (!found) {
      found = { name, color: seriesColor(colors, colorIndex), data: [] }
      groups.set(key, found)
    }
    return found
  }
  /** Boxes placed per color group and category. */
  const placed = new Map<string, number>()
  for (const s of panel.series) {
    const frame = s.frame
    const { stats, at: category, offScale } = frameBox(
      frame,
      viz,
      axes.category,
      axes.value.log,
    )
    skipped.noValue += stats.noValue
    const name = panel.byColor ? s.name : ''
    // Every color group has a series, also without boxes.
    group(name, 0, s.colorIndex)
    if (!stats.box) continue
    if (category.at === null) {
      skipped[category.why] += stats.n
      continue
    }
    const b = stats.box
    if (offScale) {
      skipped.offScaleBox += 1
      continue
    }
    const at = JSON.stringify([name, category.at])
    const slot = placed.get(at) ?? 0
    placed.set(at, slot + 1)
    const color = seriesColor(colors, s.colorIndex)
    group(name, slot, s.colorIndex).data.push({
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
