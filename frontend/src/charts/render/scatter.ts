// The scatter plot (docs/rest/chart-spec.md, "Visualizations"; FR-15, FR-24):
// one dot per point, x and y each a column or an attribute. A point without a
// place on either axis is counted instead, by why it has none.
import type { ChartOption, ScatterSeriesOption } from '../echarts'
import {
  type AxisInfo,
  baseOption,
  echartsAxis,
  formatPosition,
  noneSkipped,
  place,
  seriesColor,
} from './axes'
import { attachmentLayer, attachmentMarkers } from './attachments'
import { type RenderContext, tooltipHtml } from './labels'
import type { Panel } from './layout'
import type { PanelOption } from './line'
import type { Scatter } from './spec'

/** A dot with the units of its x and y, which may differ between frames. */
type Dot = { value: [number, number]; units: [string, string] }

export function scatterOption(
  panel: Panel,
  viz: Scatter,
  axes: { x: AxisInfo; y: AxisInfo },
  { colors, t, attachments }: RenderContext,
): PanelOption {
  const skipped = noneSkipped()
  const series: ScatterSeriesOption[] = panel.series.map((s) => {
    const data: Dot[] = []
    for (let i = 0; i < s.frame.points.length; i++) {
      const x = place(axes.x, s.frame, i, viz.x)
      const y = place(axes.y, s.frame, i, viz.y)
      // A point counts once, for the first reason.
      if (x.at === null || y.at === null) {
        skipped[x.at === null ? x.why : (y as { why: keyof typeof skipped }).why] += 1
        continue
      }
      data.push({ value: [x.at, y.at], units: [x.unit, y.unit] })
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
  if (viz.attachments && attachments && attachments.length > 0) {
    const markers = attachmentMarkers(
      panel,
      viz.x,
      axes.x,
      attachments,
      (frame, i) => place(axes.y, frame, i, viz.y).at,
    )
    series.push(...attachmentLayer(markers, colors, t('charts.attachments.series')))
  }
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
        const dot = p.data as Dot
        const [x, y] = dot.value
        return tooltipHtml(p.seriesName ?? '', [
          {
            name: axes.x.name,
            value: formatPosition(axes.x, x, t, dot.units[0]),
          },
          {
            name: axes.y.name,
            value: formatPosition(axes.y, y, t, dot.units[1]),
          },
        ])
      },
    },
    xAxis: echartsAxis(axes.x, colors, 'x'),
    yAxis: echartsAxis(axes.y, colors, 'y'),
    series,
  }
  return { option, skipped }
}
