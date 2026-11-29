// The scatter plot (ADR 0022, "Visualizations"; FR-15, FR-24): one dot per
// point, x and y each a column or an attribute. A point without a value on
// either axis has no place and is counted instead.
import type { ChartOption, ScatterSeriesOption } from '../echarts'
import {
  type AxisInfo,
  baseOption,
  echartsAxis,
  formatPosition,
  position,
  seriesColor,
} from './axes'
import { type RenderContext, tooltipHtml } from './labels'
import type { Panel } from './layout'
import type { PanelOption } from './line'
import type { Scatter } from './spec'

export function scatterOption(
  panel: Panel,
  viz: Scatter,
  axes: { x: AxisInfo; y: AxisInfo },
  { colors, t }: RenderContext,
): PanelOption {
  let noValue = 0
  const series: ScatterSeriesOption[] = panel.series.map((s) => {
    const data: number[][] = []
    for (let i = 0; i < s.frame.points.length; i++) {
      const x = position(axes.x, s.frame, i, viz.x)
      const y = position(axes.y, s.frame, i, viz.y)
      if (x === null || y === null) {
        noValue += 1
        continue
      }
      data.push([x, y])
    }
    return {
      type: 'scatter',
      name: s.name,
      data,
      symbolSize: 7,
      color: seriesColor(colors, s.colorIndex),
      emphasis: { focus: 'series' },
    }
  })
  const names = new Set(panel.series.map((s) => s.name))
  const base = baseOption(colors, names.size > 1 || [...names][0] !== '')
  const option: ChartOption = {
    ...base,
    tooltip: {
      ...base.tooltip,
      trigger: 'item',
      formatter: (params) => {
        const p = [params].flat()[0]
        if (!p) return ''
        const [x, y] = p.value as number[]
        return tooltipHtml(p.seriesName ?? '', [
          { name: axes.x.name, value: formatPosition(axes.x, x!, t) },
          { name: axes.y.name, value: formatPosition(axes.y, y!, t) },
        ])
      },
    },
    xAxis: echartsAxis(axes.x, colors, 'x'),
    yAxis: echartsAxis(axes.y, colors, 'y'),
    series,
  }
  return { option, noValue }
}
