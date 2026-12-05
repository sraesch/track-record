// Text of a chart: values with their units, group keys, names of lines and
// axes, tooltips. Labels come from the metric, the unit and the attributes
// (docs/rest/chart-spec.md, "Visualizations").
import type { TFunction } from 'i18next'
import { formatDateTime, formatNumber, formatRounded } from '../../format'
import type { ChartColors } from '../colors'
import {
  type AxisKind,
  type ChartFrame,
  type KeyValue,
  sharedAttribute,
} from './data'
import type { Annotation } from '../run/stream'

/** What every builder needs besides the data. */
export type RenderContext = {
  colors: ChartColors
  t: TFunction
  /** For a line that shows them: the annotations it covers (FR-18). */
  annotations?: readonly Annotation[]
}

/** A value with its unit, numbers rounded (`formatRounded`). */
export function formatValue(
  value: unknown,
  unit: string,
  t: TFunction,
  { exact = false }: { exact?: boolean } = {},
): string {
  if (value === null || value === undefined) return t('common.none')
  let text: string
  if (typeof value === 'number') {
    text = exact ? formatNumber(value) : formatRounded(value)
  } else if (typeof value === 'string') {
    text = value
  } else {
    text = JSON.stringify(value)
  }
  return unit ? t('common.valueWithUnit', { value: text, unit }) : text
}

/** A value on an axis of `kind`: times as dates. */
export function formatAxisValue(
  kind: AxisKind,
  value: number,
  unit: string,
  t: TFunction,
): string {
  if (kind === 'time') return formatDateTime(new Date(value).toISOString())
  return formatValue(value, unit, t)
}

/** A group key: `device.name: pixel-8, param.size: 10 MB`. */
export function keyLabel(key: readonly KeyValue[], t: TFunction): string {
  return key
    .map((k) =>
      t('charts.keyPart', {
        name: k.name,
        value: formatValue(k.value, k.unit ?? '', t),
      }),
    )
    .join(t('charts.keySeparator'))
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Names of frames: the attributes in which they differ, in the order of
 * their names. Frames that differ in none are numbered (by `numbers`, e.g.
 * within their panel); a single frame has no name.
 */
export function frameNames(
  frames: readonly ChartFrame[],
  t: TFunction,
  /** Attributes the frames are named by elsewhere, e.g. in a panel title. */
  except: ReadonlySet<string> = new Set(),
  /** The number of each frame where it needs one; by default its position. */
  numbers?: readonly number[],
): string[] {
  const names = new Set<string>()
  for (const f of frames) Object.keys(f.attributes).forEach((n) => names.add(n))
  const differing = [...names]
    .filter((name) => {
      if (except.has(name)) return false
      const first = frames[0]!.attributes[name]
      return frames.some((f) => !same(f.attributes[name], first))
    })
    .sort()
  return frames.map((frame, i) => {
    if (differing.length === 0) {
      return frames.length === 1
        ? ''
        : t('charts.frameNumber', { number: numbers?.[i] ?? i + 1 })
    }
    return differing
      .map((name) => {
        const attr = frame.attributes[name]
        return t('charts.keyPart', {
          name,
          value: formatValue(attr?.value, attr?.unit ?? '', t),
        })
      })
      .join(t('charts.keySeparator'))
  })
}

/**
 * The name of an axis: the metric for its column `y`, `mean of load_time`
 * for another column of a metric, the x-dimension of a series for `x`, or
 * the name of the column or attribute; with the unit.
 */
export function axisName(
  frames: readonly ChartFrame[],
  role: string,
  unit: string,
  t: TFunction,
): string {
  const column = frames
    .flatMap((f) => f.columns)
    .find((c) => c.name === role)
  let name = role
  if (column?.dimension) {
    name = column.dimension
  } else if (column && role !== 'x') {
    const metric = sharedAttribute(frames, 'metric')
    if (typeof metric === 'string') {
      name =
        role === 'y' ? metric : t('charts.columnOf', { column: role, metric })
    }
  }
  return unit ? t('charts.withUnit', { name, unit }) : name
}

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

/** Text for the HTML of an ECharts tooltip. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => entities[c]!)
}

/**
 * One line of a tooltip. `marker` is the colored dot ECharts makes for a
 * series (its HTML, built from the chart's own colors).
 */
export type TooltipLine = { marker?: string; name: string; value: string }

/** The HTML of a tooltip, every text escaped. */
export function tooltipHtml(
  header: string,
  lines: readonly TooltipLine[],
): string {
  const rows = lines.map((line) => {
    const name = line.name ? `${escapeHtml(line.name)}: ` : ''
    return `<div>${line.marker ?? ''}${name}<b>${escapeHtml(line.value)}</b></div>`
  })
  return `<div>${escapeHtml(header)}</div>${rows.join('')}`
}

/**
 * A value of a point for a tooltip: the number with its unit, or "no
 * value" (FR-12a), with the counts of a reduce where the frame has them.
 */
export function pointText(
  value: number | null,
  unit: string,
  counts: { n: number | null; noValue: number | null },
  t: TFunction,
  /** The value is computed against a partner: no value is not computable. */
  computed = false,
): string {
  const text =
    value === null
      ? t(computed ? 'charts.notComputable' : 'charts.noValue')
      : formatValue(value, unit, t)
  if (counts.n === null && counts.noValue === null) return text
  return t('charts.withCounts', {
    value: text,
    n: counts.n === null ? t('common.none') : formatNumber(counts.n),
    noValue:
      counts.noValue === null ? t('common.none') : formatNumber(counts.noValue),
  })
}
