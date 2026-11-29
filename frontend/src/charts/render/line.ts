// The line chart (ADR 0022, "Visualizations"; FR-18, FR-19, FR-24): one
// line per frame, an optional band between `low` and `high`, and marks
// where chosen attributes change from one point to the next.
import type { ChartOption, LineSeriesOption } from '../echarts'
import {
  type AxisInfo,
  baseOption,
  echartsAxis,
  formatPosition,
  lineType,
  position,
  seriesColor,
} from './axes'
import { type ChartFrame, columnValue, pointAttribute } from './data'
import { type RenderContext, pointText, tooltipHtml } from './labels'
import type { Panel } from './layout'
import type { Line } from './spec'

/** The option of one panel, and how many of its points have no value. */
export type PanelOption = { option: ChartOption; noValue: number }

export type LineAxes = { x: AxisInfo; y: AxisInfo }

/** Lines with up to this many points show a dot per point. */
const dotsUpTo = 60

/** Opacity of a band. */
const bandOpacity = 0.18

/** The id of the series that draws a frame's line; bands have others. */
const lineId = (i: number) => `line:${i}`

function counts(frame: ChartFrame, i: number) {
  const has = (name: string) => frame.columns.some((c) => c.name === name)
  return {
    n: has('n') ? columnValue(frame, i, 'n') : null,
    noValue: has('n_no_value') ? columnValue(frame, i, 'n_no_value') : null,
  }
}

/** The positions where one of `marks` changes from the previous point. */
export function changes(
  frame: ChartFrame,
  marks: readonly string[],
): { index: number; names: string[] }[] {
  const out: { index: number; names: string[] }[] = []
  for (let i = 1; i < frame.points.length; i++) {
    const names = marks.filter(
      (name) =>
        JSON.stringify(pointAttribute(frame, i, name)?.value) !==
        JSON.stringify(pointAttribute(frame, i - 1, name)?.value),
    )
    if (names.length > 0) out.push({ index: i, names })
  }
  return out
}

export function lineOption(
  panel: Panel,
  viz: Line,
  axes: LineAxes,
  { colors, t }: RenderContext,
): PanelOption {
  let noValue = 0
  const series: LineSeriesOption[] = []
  // Point data per line, for the tooltip: [x, y, n, n_no_value].
  panel.series.forEach((s, index) => {
    const frame = s.frame
    const color = seriesColor(colors, s.colorIndex)
    const data: (number | null)[][] = []
    const low: (number | null)[][] = []
    const spread: (number | null)[][] = []
    const xs: (number | null)[] = []
    for (let i = 0; i < frame.points.length; i++) {
      const x = position(axes.x, frame, i, viz.x)
      xs.push(x)
      if (x === null) continue
      let y = columnValue(frame, i, viz.y)
      if (y === null) noValue += 1
      if (y !== null && axes.y.log && y <= 0) y = null
      const c = counts(frame, i)
      data.push([x, y, c.n, c.noValue])
      if (viz.low && viz.high) {
        const lo = columnValue(frame, i, viz.low)
        const hi = columnValue(frame, i, viz.high)
        const ok = lo !== null && hi !== null && !(axes.y.log && lo <= 0)
        low.push([x, ok ? lo : null])
        spread.push([x, ok ? hi - lo : null])
      }
    }
    const marks = changes(frame, viz.marks)
      .filter((m) => xs[m.index] !== null && xs[m.index] !== undefined)
      .map((m) => ({
        xAxis: xs[m.index]!,
        label: { formatter: t('charts.changed', { names: m.names.join(', ') }) },
      }))
    series.push({
      type: 'line',
      id: lineId(index),
      name: s.name,
      data,
      encode: { x: 0, y: 1 },
      showSymbol: data.length <= dotsUpTo,
      symbolSize: 5,
      connectNulls: false,
      color,
      lineStyle: { width: 2, type: lineType(colors, s.colorIndex) },
      emphasis: { focus: 'series' },
      z: 3,
      ...(marks.length > 0
        ? {
            markLine: {
              symbol: 'none',
              lineStyle: { color: colors.axis, type: 'dashed', width: 1 },
              label: {
                color: colors.secondaryText,
                position: 'insideEndTop',
              },
              data: marks,
            },
          }
        : {}),
    })
    if (viz.low && viz.high) {
      const stack = `band:${index}`
      const band = {
        type: 'line' as const,
        name: s.name,
        stack,
        symbol: 'none',
        silent: true,
        connectNulls: false,
        color,
        lineStyle: { opacity: 0 },
        encode: { x: 0, y: 1 },
        z: 1,
      }
      series.push({ ...band, id: `band-low:${index}`, data: low })
      series.push({
        ...band,
        id: `band-high:${index}`,
        data: spread,
        areaStyle: { color, opacity: bandOpacity },
      })
    }
  })

  const names = new Set(panel.series.map((s) => s.name))
  const base = baseOption(colors, names.size > 1 || [...names][0] !== '')
  return {
    noValue,
    option: {
      ...base,
      tooltip: {
        ...base.tooltip,
        trigger: 'axis',
        formatter: (params) => {
          const list = [params].flat()
          const first = list[0]
          if (!first) return ''
          const header = formatPosition(
            axes.x,
            Number((first.value as unknown[])[0]),
            t,
          )
          const lines = list
            .filter((p) => String(p.seriesId).startsWith('line:'))
            .map((p) => {
              const [, y, n, nNo] = p.value as (number | null)[]
              return {
                color: String(p.color),
                name: p.seriesName ?? '',
                value: pointText(
                  y ?? null,
                  axes.y.unit,
                  { n: n ?? null, noValue: nNo ?? null },
                  t,
                ),
              }
            })
          return tooltipHtml(header, lines)
        },
      },
      xAxis: echartsAxis(axes.x, colors, 'x'),
      yAxis: echartsAxis(axes.y, colors, 'y'),
      series,
    },
  }
}
