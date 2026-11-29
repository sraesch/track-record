// The axes of a chart: what kind each role makes, its name and unit, the
// order of categories and, when there are several panels, a range they
// share so that small multiples compare (ADR 0022, "Visualizations").
// Units are converted by the server (FR-13); an axis shows the unit the
// values come in.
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
  roleUnit,
  roleValue,
} from './data'
import { axisName, formatAxisValue, formatValue } from './labels'

export type AxisInfo = {
  kind: AxisKind
  log: boolean
  /** With the unit, e.g. "load_time (s)". */
  name: string
  unit: string
  /** Category keys in the order of first appearance. */
  categories: string[]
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
 */
export function axisInfo(
  frames: readonly ChartFrame[],
  name: string,
  {
    log,
    shared,
    category = false,
    t,
  }: { log: boolean; shared: boolean; category?: boolean; t: TFunction },
): AxisInfo {
  const kind = category ? 'category' : axisKind(frames, name)
  const unit = roleUnit(frames, name)
  const info: AxisInfo = {
    kind,
    log: log && kind === 'value',
    name: axisName(frames, name, unit, t),
    unit,
    categories: [],
    categoryLabels: [],
  }
  const seen = new Map<string, number>()
  let min = Infinity
  let max = -Infinity
  for (const frame of frames) {
    // A frame without points still has a category (a box without values).
    const n = kind === 'category' ? Math.max(frame.points.length, 1) : frame.points.length
    for (let i = 0; i < n; i++) {
      const { value, unit: own } = roleValue(frame, i, name)
      if (kind === 'category') {
        const key = categoryKey(value)
        if (!seen.has(key)) {
          seen.set(key, seen.size)
          info.categories.push(key)
          info.categoryLabels.push(categoryLabel(value, own, t))
        }
        continue
      }
      const v = axisValue(kind, value)
      if (v === null || typeof v !== 'number') continue
      if (info.log && v <= 0) continue
      min = Math.min(min, v)
      max = Math.max(max, v)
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

/**
 * The position of a value on the axis: a number, the time in ms, or the
 * index of its category. Null where it has none (no value, or not
 * positive on a log axis).
 */
export function position(
  info: AxisInfo,
  frame: ChartFrame,
  i: number,
  name: string,
): number | null {
  const { value } = roleValue(frame, i, name)
  if (info.kind === 'category') {
    const index = info.categories.indexOf(categoryKey(value))
    return index < 0 ? null : index
  }
  const v = axisValue(info.kind, value)
  if (typeof v !== 'number') return null
  if (info.log && v <= 0) return null
  return v
}

/** A position as the tooltip shows it. */
export function formatPosition(
  info: AxisInfo,
  value: number,
  t: TFunction,
): string {
  if (info.kind === 'category') return info.categoryLabels[value] ?? ''
  return formatAxisValue(info.kind, value, info.unit, t)
}

/** The ECharts axis of `info`, styled like the app's other charts. */
export function echartsAxis(
  info: AxisInfo,
  colors: ChartColors,
  placement: 'x' | 'y',
  /** Starts at zero, as bars must. */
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
  const range = { min: info.min, max: info.max }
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
