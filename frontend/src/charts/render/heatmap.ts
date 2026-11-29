// The heatmap (ADR 0022, "Visualizations"; FR-24): one cell per point, at
// the categories of x and y, colored by `value`. A cell without a value is
// drawn in a neutral color of its own and named in the tooltip (FR-12a).
import type { ChartOption, HeatmapSeriesOption } from '../echarts'
import {
  type AxisInfo,
  baseOption,
  echartsAxis,
  formatPosition,
  position,
} from './axes'
import { columnValue } from './data'
import {
  type RenderContext,
  formatValue,
  pointText,
  tooltipHtml,
} from './labels'
import type { Panel } from './layout'
import type { PanelOption } from './line'
import type { Heatmap } from './spec'

/** The range of the colors, shared by the panels. */
export type ColorRange = { min: number; max: number }

/** The color value of a cell: on a log axis, the logarithm. */
export function colorValue(value: number, log: boolean): number | null {
  if (!log) return value
  return value > 0 ? Math.log10(value) : null
}

export function heatmapOption(
  panel: Panel,
  viz: Heatmap,
  axes: { x: AxisInfo; y: AxisInfo; value: AxisInfo },
  range: ColorRange | null,
  { colors, t }: RenderContext,
): PanelOption {
  let noValue = 0
  // [x, y, color, value]
  const cells: number[][] = []
  const empty: number[][] = []
  for (const s of panel.series) {
    const frame = s.frame
    for (let i = 0; i < frame.points.length; i++) {
      const x = position(axes.x, frame, i, viz.x)
      const y = position(axes.y, frame, i, viz.y)
      if (x === null || y === null) continue
      const v = columnValue(frame, i, viz.value)
      const c = v === null ? null : colorValue(v, axes.value.log)
      if (v === null || c === null) {
        if (v === null) noValue += 1
        empty.push([x, y, 0])
      } else {
        cells.push([x, y, c, v])
      }
    }
  }
  const series: HeatmapSeriesOption[] = [
    {
      type: 'heatmap',
      id: 'cells',
      name: axes.value.name,
      data: cells,
      encode: { x: 0, y: 1, value: 2 },
      emphasis: { itemStyle: { borderColor: colors.text, borderWidth: 1 } },
    },
    {
      type: 'heatmap',
      id: 'no-value',
      name: t('charts.noValue'),
      data: empty,
      encode: { x: 0, y: 1, value: 2 },
      // Unlike any color of a value: an outline that says so.
      itemStyle: { borderColor: colors.axis, borderWidth: 1, borderType: 'dashed' },
      label: {
        show: true,
        formatter: t('charts.noValue'),
        color: colors.secondaryText,
      },
    },
  ]
  const base = baseOption(colors, false)
  const option: ChartOption = {
    ...base,
    grid: { ...base.grid, top: 24, right: 72 },
    tooltip: {
      ...base.tooltip,
      trigger: 'item',
      formatter: (params) => {
        const p = [params].flat()[0]
        if (!p) return ''
        const [x, y, , v] = p.value as number[]
        return tooltipHtml(
          [
            formatPosition(axes.x, x!, t),
            formatPosition(axes.y, y!, t),
          ].join(t('charts.keySeparator')),
          [
            {
              name: axes.value.name,
              value: pointText(
                p.seriesId === 'no-value' ? null : (v ?? null),
                axes.value.unit,
                { n: null, noValue: null },
                t,
              ),
            },
          ],
        )
      },
    },
    // ECharts colors every heatmap series through a visual map: the
    // cells by their value, those without one in a neutral color.
    visualMap: [
      {
        type: 'continuous',
        seriesIndex: 0,
        dimension: 2,
        min: range?.min ?? 0,
        max: range?.max ?? 1,
        calculable: false,
        orient: 'vertical',
        right: 0,
        top: 'middle',
        itemHeight: 120,
        inRange: { color: [colors.surface, colors.lines[0]!] },
        textStyle: { color: colors.secondaryText },
        // The ends of the scale, high first.
        text: range
          ? [range.max, range.min].map((v) =>
              formatValue(axes.value.log ? 10 ** v : v, axes.value.unit, t),
            )
          : undefined,
      },
      {
        type: 'continuous',
        seriesIndex: 1,
        dimension: 2,
        min: 0,
        max: 1,
        show: false,
        inRange: { color: ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'] },
      },
    ],
    xAxis: echartsAxis(axes.x, colors, 'x'),
    yAxis: echartsAxis(axes.y, colors, 'y'),
    series,
  }
  return { option, noValue }
}

/** The range of the colors over all panels; null without values. */
export function colorRange(panels: readonly Panel[], viz: Heatmap, log: boolean) {
  let min = Infinity
  let max = -Infinity
  for (const panel of panels) {
    for (const s of panel.series) {
      for (let i = 0; i < s.frame.points.length; i++) {
        const v = columnValue(s.frame, i, viz.value)
        const c = v === null ? null : colorValue(v, log)
        if (c === null) continue
        min = Math.min(min, c)
        max = Math.max(max, c)
      }
    }
  }
  return min <= max ? { min, max: max === min ? min + 1 : max } : null
}
