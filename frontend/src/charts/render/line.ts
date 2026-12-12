// The line chart (docs/rest/chart-spec.md, "Visualizations"; FR-18, FR-19,
// FR-24): one line per frame, an optional band between `low` and `high`, and
// marks where chosen attributes change from one point to the next.
import type {
  ChartOption,
  LineSeriesOption,
  ScatterSeriesOption,
} from '../echarts'
import { nearAttachmentsHtml, nearMarkers } from '../attachments/markers'
import { attachmentLayer, attachmentMarkers, nearTolerance } from './attachments'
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
  axisValue,
  columnValue,
  pointAttribute,
  roleSource,
} from './data'
import { type RenderContext, pointText, tooltipHtml } from './labels'
import type { Panel } from './layout'
import type { Line } from './spec'
import type { Annotation } from '../run/stream'

/**
 * The option of one panel, and the points it could not draw: without a
 * value (FR-12a), without a place on an axis, or off a log scale.
 */
export type PanelOption = { option: ChartOption; skipped: Skipped }

export type LineAxes = { x: AxisInfo; y: AxisInfo }

/** Lines with up to this many points show a dot per point. */
const dotsUpTo = 60

/**
 * The size of the dot of each point of a line: 5 for every point with a
 * value where `all`, else only for isolated points (a drawn y with no
 * drawn y next to it), 0 for the others.
 */
export function symbolSizes(
  data: readonly (readonly (number | null)[])[],
  all: boolean,
): (value: unknown, params: { dataIndex: number }) => number {
  const drawn = (i: number) => data[i] !== undefined && data[i]![1] !== null
  return (_, { dataIndex: i }) =>
    drawn(i) && (all || (!drawn(i - 1) && !drawn(i + 1))) ? 5 : 0
}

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

/**
 * `n` and `n_no_value` of a point, where the frame has them (a reduce).
 * For a column of a match input (`a.mean`), the counts of that input
 * (`a.n`); else the frame's own, or those of the first input (`a`) for a
 * column computed from it (`relative`).
 */
export function counts(frame: ChartFrame, i: number, column?: string) {
  const has = (name: string) => frame.columns.some((c) => c.name === name)
  const dot = column?.indexOf('.') ?? -1
  const prefix = dot > 0 ? `${column!.slice(0, dot)}.` : ''
  // Both counts come from one place: the input's, the frame's or `a`'s.
  const from =
    [prefix, '', 'a.'].find((p) => has(`${p}n`) || has(`${p}n_no_value`)) ?? ''
  const n = `${from}n`
  const noValue = `${from}n_no_value`
  return {
    n: has(n) ? columnValue(frame, i, n) : null,
    noValue: has(noValue) ? columnValue(frame, i, noValue) : null,
  }
}

/**
 * Where the annotations of a line are drawn: a run's at the first point of
 * that run, one at a time on a time axis. Annotations of test cases have
 * no place; the list under the chart shows every annotation.
 */
export function annotationMarks(
  panel: Panel,
  viz: Line,
  x: AxisInfo,
  annotations: readonly Annotation[],
): { at: number; annotation: Annotation }[] {
  const out: { at: number; annotation: Annotation }[] = []
  for (const annotation of annotations) {
    let at: number | null = null
    if (annotation.run_id) {
      for (const s of panel.series) {
        for (let i = 0; at === null && i < s.frame.points.length; i++) {
          if (pointAttribute(s.frame, i, 'run.id')?.value === annotation.run_id) {
            const placed = place(x, s.frame, i, viz.x)
            if (placed.at !== null) at = placed.at
          }
        }
        if (at !== null) break
      }
    } else if (annotation.occurred_at && x.kind === 'time') {
      const v = axisValue('time', annotation.occurred_at)
      at = typeof v === 'number' ? v : null
    }
    if (at !== null) out.push({ at, annotation })
  }
  return out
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

/** The first line of an annotation, cut to fit next to a mark. */
function shorten(body: string, max = 40): string {
  const first = body.split('\n', 1)[0] ?? ''
  return first.length > max ? `${first.slice(0, max - 1)}…` : first
}

export function lineOption(
  panel: Panel,
  viz: Line,
  axes: LineAxes,
  { colors, t, annotations, attachments }: RenderContext,
): PanelOption {
  const skipped = noneSkipped()
  const series: (LineSeriesOption | ScatterSeriesOption)[] = []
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
      const c = counts(frame, i, viz.y)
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
      // Dots on short lines; on long ones only where a point has no drawn
      // neighbour, which would otherwise be drawn neither as a segment nor
      // as a dot (connectNulls is off).
      showSymbol: true,
      showAllSymbol: true,
      symbolSize: symbolSizes(data, data.length <= dotsUpTo),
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

  const noted = annotationMarks(panel, viz, axes.x, annotations ?? [])
  if (noted.length > 0) {
    // On a series of its own without points, so that the tooltip and the
    // legend leave it out.
    series.push({
      type: 'line',
      id: 'annotations',
      data: [],
      silent: true,
      markLine: {
        symbol: 'none',
        silent: true,
        lineStyle: { color: colors.secondaryText, type: 'dotted', width: 1 },
        label: { color: colors.secondaryText, position: 'insideEndBottom' },
        data: noted.map((m) => ({
          xAxis: m.at,
          // A function: a body may hold braces, which ECharts reads as a
          // template in a text.
          label: { formatter: () => shorten(m.annotation.body) },
        })),
      },
    })
  }

  const markers =
    viz.attachments && attachments && attachments.length > 0
      ? attachmentMarkers(panel, viz.x, axes.x, attachments, (frame, i) => {
          const y = columnValue(frame, i, viz.y)
          return y === null || (axes.y.log && y <= 0) ? null : y
        })
      : []
  series.push(...attachmentLayer(markers, colors, t('charts.attachments.series')))
  const tolerance = markers.length > 0 ? nearTolerance(panel, viz.x, axes.x) : 0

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
                  viz.computed?.includes(viz.y) ?? false,
                ),
              }
            })
          // The attachments near the mouse (ADR 0030), where x is a number.
          const near =
            markers.length > 0 && typeof x === 'number'
              ? nearMarkers(markers, x, tolerance)
              : []
          return (
            tooltipHtml(header, lines) +
            nearAttachmentsHtml(near, t('charts.attachments.near'), (at) =>
              formatPosition(axes.x, at, t, unitAt(axes.x, xUnit)),
            )
          )
        },
      },
      xAxis: echartsAxis(axes.x, colors, 'x'),
      yAxis: echartsAxis(axes.y, colors, 'y'),
      series,
    },
  }
}
