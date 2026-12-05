// The axes of a chart: what kind each role makes, its name and unit, the
// order of categories and, when there are several panels, a range they
// share so that small multiples compare (docs/rest/chart-spec.md,
// "Visualizations"). Units are converted by the server (FR-13); an axis shows
// the units the values come in. Where they still differ (units that do not
// convert, on an axis without a unit of its own), it names them all, and
// tooltips show each value in its own.
import type { TFunction } from 'i18next'
import type { ChartColors } from '../colors'
import type { AxisOption } from '../echarts'
import {
  type AxisKind,
  type ChartFrame,
  type RoleValue,
  axisKind,
  axisValue,
  categoryKey,
  roleSource,
  roleUnits,
  roleValue,
} from './data'
import { axisName, formatAxisValue, formatValue } from './labels'

export type AxisInfo = {
  kind: AxisKind
  log: boolean
  /** With the unit, e.g. "load_time (s)". */
  name: string
  /** The first unit of the values; `units` has all of them. */
  unit: string
  /** The units of the values, in the order they appear; '' for values
   * without one. */
  units: string[]
  /** Category keys in the order of first appearance. */
  categories: string[]
  /** The index of each category key. */
  index: Map<string, number>
  /** What each category shows. */
  categoryLabels: string[]
  /** Shared by the panels; undefined lets ECharts choose. */
  min?: number
  max?: number
}

/**
 * The axis of role `name` over all frames of a chart. `shared` fixes the
 * range of number and time axes, for several panels; `category` makes a
 * category axis whatever the values are (bars, boxes, heatmap cells).
 * `also` names the columns drawn on the axis besides `name` (bands and
 * error bars), which the shared range includes where all of them can be
 * drawn; with `alsoNeedsValue`, only where `name` can be drawn too (error
 * bars belong to a bar). `where` tells which points are drawn: only they
 * count for the shared range.
 */
export function axisInfo(
  frames: readonly ChartFrame[],
  name: string,
  {
    log,
    shared,
    category = false,
    also = [],
    alsoNeedsValue = false,
    where,
    t,
  }: {
    log: boolean
    shared: boolean
    category?: boolean
    also?: readonly string[]
    alsoNeedsValue?: boolean
    where?: (frame: ChartFrame, i: number) => boolean
    t: TFunction
  },
): AxisInfo {
  const kind = category ? 'category' : axisKind(frames, name)
  const units = roleUnits(frames, name)
  const named = units.filter(Boolean)
  const unit = named[0] ?? ''
  const info: AxisInfo = {
    kind,
    log: log && kind === 'value',
    name: axisName(frames, name, named.join(t('charts.keySeparator')), t),
    unit,
    units,
    categories: [],
    index: new Map(),
    categoryLabels: [],
  }
  const seen = info.index
  let min = Infinity
  let max = -Infinity
  const onScale = (v: unknown): v is number =>
    typeof v === 'number' && !(info.log && v <= 0)
  for (const frame of frames) {
    // A frame without points still has a category (a box without values).
    const n = kind === 'category' ? Math.max(frame.points.length, 1) : frame.points.length
    for (let i = 0; i < n; i++) {
      const { value, unit: own } = roleValue(frame, i, name)
      if (kind === 'category') {
        // No value and a missing attribute have no place, not a category.
        if (value === null) continue
        const key = categoryKey(value, own)
        if (!seen.has(key)) {
          seen.set(key, seen.size)
          info.categories.push(key)
          info.categoryLabels.push(categoryLabel(value, own, t))
        }
        continue
      }
      if (!shared || (where && !where(frame, i))) continue
      const v = axisValue(kind, value)
      const drawn = [v]
      if (also.length > 0 && (!alsoNeedsValue || onScale(v))) {
        const bounds = also.map((other) =>
          axisValue(kind, roleValue(frame, i, other).value),
        )
        if (bounds.every(onScale)) drawn.push(...bounds)
      }
      for (const d of drawn) {
        if (!onScale(d)) continue
        min = Math.min(min, d)
        max = Math.max(max, d)
      }
    }
  }
  if (shared && kind !== 'category' && min <= max) {
    const [lo, hi] =
      kind === 'time' ? [min, max] : niceRange(min, max, info.log)
    info.min = lo
    info.max = hi
  }
  return info
}

/**
 * A range around `min` and `max` on round numbers, so that the ticks
 * ECharts chooses meet its ends: multiples of a step of 1, 2 or 5 times a
 * power of ten, or powers of ten on a log axis.
 */
export function niceRange(
  min: number,
  max: number,
  log: boolean,
): [number, number] {
  if (log) {
    return [10 ** Math.floor(Math.log10(min)), 10 ** Math.ceil(Math.log10(max))]
  }
  if (min === max) return [min, max]
  const rough = (max - min) / 5
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const r = rough / magnitude
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * magnitude
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step]
}

function categoryLabel(value: RoleValue, unit: string, t: TFunction): string {
  return formatValue(value, unit, t, { exact: true })
}

/** Why a point has no place on an axis. */
export type Unplaced = 'noValue' | 'missing' | 'offScale'

/**
 * Points a chart could not draw, by reason; and what a log scale cannot
 * show besides points: boxes (`offScaleBox`) and bands or error bars
 * (`offScaleRange`) that reach 0 or below.
 */
export type Skipped = Record<Unplaced | 'offScaleBox' | 'offScaleRange', number>

export const noneSkipped = (): Skipped => ({
  noValue: 0,
  missing: 0,
  offScale: 0,
  offScaleBox: 0,
  offScaleRange: 0,
})

/**
 * The place of a value on the axis (a number, the time in ms, or the
 * index of its category) with its unit; or why it has none: a column
 * without a value (FR-12a), a missing attribute or one that is no number
 * or time, or a value of 0 or below on a log scale.
 */
export function place(
  info: AxisInfo,
  frame: ChartFrame,
  i: number,
  name: string,
): { at: number; unit: string } | { at: null; why: Unplaced } {
  const { value, unit } = roleValue(frame, i, name)
  if (value === null) {
    const column = roleSource(frame, name).kind === 'column'
    return { at: null, why: column ? 'noValue' : 'missing' }
  }
  if (info.kind === 'category') {
    const index = info.index.get(categoryKey(value, unit))
    return index === undefined
      ? { at: null, why: 'missing' }
      : { at: index, unit }
  }
  const v = axisValue(info.kind, value)
  if (typeof v !== 'number') return { at: null, why: 'missing' }
  if (info.log && v <= 0) return { at: null, why: 'offScale' }
  return { at: v, unit }
}

/** Whether the point has a place on the axis of `name`. */
export const placed =
  (info: AxisInfo, name: string) =>
  (frame: ChartFrame, i: number): boolean =>
    place(info, frame, i, name).at !== null

/** A position as the tooltip shows it, in `unit` (by default the axis'). */
export function formatPosition(
  info: AxisInfo,
  value: number,
  t: TFunction,
  unit: string = info.unit,
): string {
  if (info.kind === 'category') return info.categoryLabels[value] ?? ''
  return formatAxisValue(info.kind, value, unit, t)
}

/** The ECharts axis of `info`, styled like the app's other charts. */
export function echartsAxis(
  info: AxisInfo,
  colors: ChartColors,
  placement: 'x' | 'y',
  /** Starts at zero, as bars must, also with a range shared by panels. */
  { zero = false }: { zero?: boolean } = {},
): AxisOption {
  const common = {
    name: info.name,
    nameTextStyle: {
      color: colors.secondaryText,
      ...(placement === 'y' ? { align: 'left' as const } : {}),
    },
    ...(placement === 'x'
      ? { nameLocation: 'middle' as const, nameGap: 28 }
      : { nameLocation: 'end' as const }),
    axisLine: { lineStyle: { color: colors.axis } },
    axisTick: { lineStyle: { color: colors.axis } },
    splitLine: { lineStyle: { color: colors.divider } },
    axisLabel: { color: colors.secondaryText, hideOverlap: true },
  }
  const range =
    zero && !info.log && info.min !== undefined && info.max !== undefined
      ? { min: Math.min(0, info.min), max: Math.max(0, info.max) }
      : { min: info.min, max: info.max }
  switch (info.kind) {
    case 'category':
      return { ...common, type: 'category', data: info.categoryLabels }
    case 'time':
      return { ...common, type: 'time', ...range }
    case 'value':
      return info.log
        ? { ...common, type: 'log', ...range }
        : { ...common, type: 'value', scale: !zero, ...range }
  }
}

/** What every chart shares: font, grid, legend and tooltip style. */
export function baseOption(colors: ChartColors, legend: boolean) {
  return {
    animation: false,
    textStyle: { fontFamily: colors.fontFamily, color: colors.text },
    grid: { left: 8, right: 24, top: 48, bottom: 8 },
    legend: {
      show: legend,
      type: 'scroll' as const,
      top: 0,
      right: 0,
      left: 80,
      textStyle: { color: colors.text },
      inactiveColor: colors.divider,
      pageTextStyle: { color: colors.secondaryText },
    },
    tooltip: {
      // Inside the chart, so a panel at the edge of the page shows it whole.
      confine: true,
      backgroundColor: colors.surface,
      borderColor: colors.divider,
      textStyle: { color: colors.text },
    },
  }
}

/** The color of a series: the palette in order, then again. */
export function seriesColor(colors: ChartColors, index: number): string {
  return colors.lines[index % colors.lines.length]!
}

/** Lines past the palette are dotted, so no two look alike. */
export function lineType(
  colors: ChartColors,
  index: number,
): 'solid' | 'dotted' {
  return index >= colors.lines.length ? 'dotted' : 'solid'
}
