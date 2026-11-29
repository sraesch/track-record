// The line chart (ADR 0022, "Visualizations"; FR-18, FR-19, FR-24): one
// line per frame, an optional band between `low` and `high`, and marks
// where chosen attributes change from one point to the next.
import type { ChartOption, LineSeriesOption } from '../echarts'
import {
  type AxisInfo,
  type Skipped,
  baseOption,
  echartsAxis,
  formatPosition,
  lineType,
  noneSkipped,
  place,
  seriesColor,
} from './axes'
import {
  type ChartFrame,
  columnValue,
  pointAttribute,
  roleSource,
} from './data'
import { type RenderContext, pointText, tooltipHtml } from './labels'
import type { Panel } from './layout'
import type { Line } from './spec'

/**
 * The option of one panel, and the points it could not draw: without a
 * value (FR-12a), without a place on an axis, or off a log scale.
 */
export type PanelOption = { option: ChartOption; skipped: Skipped }

export type LineAxes = { x: AxisInfo; y: AxisInfo }

/** Lines with up to this many points show a dot per point. */
const dotsUpTo = 60

/** Opacity of a band. */
const bandOpacity = 0.18

/** The id of the series that draws a frame's line; bands have others. */
const lineId = (i: number) => `line:${i}`

/**
 * The unit of a value from its index in the units of its axis (`-1` for a
 * value without a unit); the axis' unit where the index is not known.
 */
export function unitAt(
  axis: AxisInfo,
  index: number | null | undefined,
): string {
  if (index === null || index === undefined) return axis.unit
  return axis.units[index] ?? ''
}

/** `n` and `n_no_value` of a point, where the frame has them (a reduce). */
export function counts(frame: ChartFrame, i: number) {
  const has = (name: string) => frame.columns.some((c) => c.name === name)
  return {
    n: has('n') ? columnValue(frame, i, 'n') : null,
    noValue: has('n_no_value') ? columnValue(frame, i, 'n_no_value') : null,
  }
}

/** The unit of column `name` in a frame. */
export function columnUnit(frame: ChartFrame, name: string): string {
  const source = roleSource(frame, name)
  return source.kind === 'column' ? source.unit : ''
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
  const skipped = noneSkipped()
  const series: LineSeriesOption[] = []
  // The unit of y of each line, for its tooltip.
  const yUnits: string[] = []
  panel.series.forEach((s, index) => {
    const frame = s.frame
    const color = seriesColor(colors, s.colorIndex)
    yUnits.push(columnUnit(frame, viz.y))
    // [x, y as drawn, n, n_no_value, y, unit of x]: y is no value where
    // it has none, or where a log scale cannot show it.
    const data: (number | null)[][] = []
    const low: (number | null)[][] = []
    const spread: (number | null)[][] = []
    const xs: (number | null)[] = []
    for (let i = 0; i < frame.points.length; i++) {
      const x = place(axes.x, frame, i, viz.x)
      xs.push(x.at)
      if (x.at === null) {
        skipped[x.why] += 1
        continue
      }
      const y = columnValue(frame, i, viz.y)
      let drawn = y
      if (y === null) {
        skipped.noValue += 1
      } else if (axes.y.log && y <= 0) {
        skipped.offScale += 1
        drawn = null
      }
      const c = counts(frame, i)
      data.push([x.at, drawn, c.n, c.noValue, y, axes.x.units.indexOf(x.unit)])
      if (viz.low && viz.high) {
        const lo = columnValue(frame, i, viz.low)
        const hi = columnValue(frame, i, viz.high)
        const off = lo !== null && hi !== null && axes.y.log && lo <= 0
        if (off) skipped.offScaleRange += 1
        const ok = lo !== null && hi !== null && !off
        low.push([x.at, ok ? lo : null])
        spread.push([x.at, ok ? hi - lo : null])
      }
    }
    const marks = changes(frame, viz.marks)
      .filter((m) => xs[m.index] !== null && xs[m.index] !== undefined)
      .map((m) => ({
        xAxis: xs[m.index]!,
        // A function, not a text: ECharts reads `{...}` in a text as a
        // template, and attribute names may hold braces.
        label: {
          formatter: () =>
            t('charts.changed', {
              names: m.names.join(t('charts.keySeparator')),
            }),
        },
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
    skipped,
    option: {
      ...base,
      tooltip: {
        ...base.tooltip,
        trigger: 'axis',
        formatter: (params) => {
          const list = [params].flat()
          // The x of a line, which knows its unit; bands do not.
          const first =
            list.find((p) => String(p.seriesId).startsWith('line:')) ?? list[0]
          if (!first) return ''
          const [x, , , , , xUnit] = first.value as (number | null)[]
          const header = formatPosition(
            axes.x,
            Number(x),
            t,
            unitAt(axes.x, xUnit),
          )
          const lines = list
            .filter((p) => String(p.seriesId).startsWith('line:'))
            .map((p) => {
              const [, , n, nNo, y] = p.value as (number | null)[]
              const index = Number(String(p.seriesId).slice('line:'.length))
              return {
                marker: typeof p.marker === 'string' ? p.marker : undefined,
                name: p.seriesName ?? '',
                value: pointText(
                  y ?? null,
                  yUnits[index] ?? axes.y.unit,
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
