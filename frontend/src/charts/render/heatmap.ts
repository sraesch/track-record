// The heatmap (docs/rest/chart-spec.md, "Visualizations"; FR-24): one cell per
// point, at the categories of x and y, colored by `value`. A cell without a
// value is outlined and says so (FR-12a); so is one that a log scale cannot
// color, with its value in the tooltip.
import type { ChartOption, HeatmapSeriesOption } from '../echarts'
import {
  type AxisInfo,
  baseOption,
  echartsAxis,
  formatPosition,
  noneSkipped,
  place,
} from './axes'
import { columnValue } from './data'
import {
  type RenderContext,
  formatValue,
  pointText,
  tooltipHtml,
} from './labels'
import type { Panel } from './layout'
import { type PanelOption, columnUnit, unitAt } from './line'
import type { Heatmap } from './spec'

/**
 * The range of the colors, shared by the panels: the scale from `min` to
 * `max`, and the lowest and highest color value of the cells, which the
 * legend shows.
 */
export type ColorRange = { min: number; max: number; ends: [number, number] }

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
  const skipped = noneSkipped()
  // A computed value without a partner is not computable (FR-12a).
  const computed = viz.computed?.includes(viz.value) ?? false
  // [x, y, color, value, unit] with the index of the unit in the axis'
  // units; cells without a color have 0 as their color and the reason
  // after the unit: 0 for no value, 1 for off the log scale.
  const cells: number[][] = []
  const empty: (number | null)[][] = []
  for (const s of panel.series) {
    const frame = s.frame
    const unit = axes.value.units.indexOf(columnUnit(frame, viz.value))
    for (let i = 0; i < frame.points.length; i++) {
      const x = place(axes.x, frame, i, viz.x)
      if (x.at === null) {
        skipped[x.why] += 1
        continue
      }
      const y = place(axes.y, frame, i, viz.y)
      if (y.at === null) {
        skipped[y.why] += 1
        continue
      }
      const v = columnValue(frame, i, viz.value)
      const c = v === null ? null : colorValue(v, axes.value.log)
      if (v === null) {
        skipped.noValue += 1
        empty.push([x.at, y.at, 0, null, unit, 0])
      } else if (c === null) {
        skipped.offScale += 1
        empty.push([x.at, y.at, 0, v, unit, 1])
      } else {
        cells.push([x.at, y.at, c, v, unit])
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
        formatter: (p) =>
          (p.value as unknown[])[5] === 1
            ? t('charts.offScaleCell')
            : t(computed ? 'charts.notComputable' : 'charts.noValue'),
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
        const [x, y, , v, unit] = p.value as (number | null)[]
        return tooltipHtml(
          [
            formatPosition(axes.x, x!, t),
            formatPosition(axes.y, y!, t),
          ].join(t('charts.keySeparator')),
          [
            {
              name: axes.value.name,
              value: pointText(
                v ?? null,
                unitAt(axes.value, unit),
                { n: null, noValue: null },
                t,
                computed,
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
        // In the unit of the values; where they come in several, the
        // axis name lists them, and the ends go without one.
        text: range
          ? [range.ends[1], range.ends[0]].map((v) =>
              formatValue(
                axes.value.log ? 10 ** v : v,
                axes.value.units.length > 1 ? '' : axes.value.unit,
                t,
              ),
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
  return { option, skipped }
}

/**
 * The range of the colors over the cells of all panels; null without
 * values. Points without a place on x or y have no cell and don't count.
 */
export function colorRange(
  panels: readonly Panel[],
  viz: Heatmap,
  axes: { x: AxisInfo; y: AxisInfo; value: AxisInfo },
): ColorRange | null {
  let min = Infinity
  let max = -Infinity
  for (const panel of panels) {
    for (const s of panel.series) {
      for (let i = 0; i < s.frame.points.length; i++) {
        if (place(axes.x, s.frame, i, viz.x).at === null) continue
        if (place(axes.y, s.frame, i, viz.y).at === null) continue
        const v = columnValue(s.frame, i, viz.value)
        const c = v === null ? null : colorValue(v, axes.value.log)
        if (c === null) continue
        min = Math.min(min, c)
        max = Math.max(max, c)
      }
    }
  }
  if (min > max) return null
  // Cells of one value get the full color, not that of the background:
  // the scale reaches below it, and the legend still says the value.
  return { min: min === max ? min - 1 : min, max, ends: [min, max] }
}
