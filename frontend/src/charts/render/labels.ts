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
import type { Annotation, ChartAttachment } from '../run/stream'

/** What every builder needs besides the data. */
export type RenderContext = {
  colors: ChartColors
  t: TFunction
  /** For a line that shows them: the annotations it covers (FR-18). */
  annotations?: readonly Annotation[]
  /**
   * For a line or scatter that shows them: the attachments of its samples
   * with their places on x (ADR 0030).
   */
  attachments?: readonly ChartAttachment[]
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
 * their names. Attributes that every frame has come first: a frame lacks
 * an attribute where its points differ in it (a line across runs has no
 * `run.status`), so a missing value tells nothing about the frame. Those
 * that only some frames have are added only where the others leave two
 * frames of a panel with the same name. Frames that differ in none are
 * numbered within their panel; a frame that is the only one of its panel
 * has no name, as there is nothing to tell apart.
 */
export function frameNames(
  frames: readonly ChartFrame[],
  t: TFunction,
  /** Attributes the frames are named by elsewhere, e.g. in a panel title. */
  except: ReadonlySet<string> = new Set(),
  /** The panel of each frame (any id); by default all are in one. */
  panels?: readonly string[],
): string[] {
  const panelOf = (i: number) => panels?.[i] ?? ''
  const counter = new Map<string, number>()
  const numbers = frames.map((_, i) => {
    const n = (counter.get(panelOf(i)) ?? 0) + 1
    counter.set(panelOf(i), n)
    return n
  })
  const names = new Set<string>()
  for (const f of frames) Object.keys(f.attributes).forEach((n) => names.add(n))
  const differing = [...names]
    .filter((name) => {
      if (except.has(name)) return false
      const first = frames[0]!.attributes[name]
      return frames.some((f) => !same(f.attributes[name], first))
    })
    // A partner's attribute (`b.param.size`) that equals the frame's own
    // (`param.size`) in every frame says nothing more.
    .filter((name) => {
      const own = name.slice(name.indexOf('.') + 1)
      return !(
        name.includes('.') &&
        names.has(own) &&
        frames.every((f) => same(f.attributes[name], f.attributes[own]))
      )
    })
    .sort()
  const inAll = differing.filter((name) =>
    frames.every((f) => name in f.attributes),
  )
  const label = (frame: ChartFrame, by: readonly string[]) =>
    by
      .map((name) => {
        const attr = frame.attributes[name]
        return t('charts.keyPart', {
          name,
          value: formatValue(attr?.value, attr?.unit ?? '', t),
        })
      })
      .join(t('charts.keySeparator'))
  // Each frame by the attributes that every frame has, if that tells the
  // frames of each panel apart.
  const seen = new Set<string>()
  const apart = frames.every((frame, i) => {
    const key = JSON.stringify([panelOf(i), label(frame, inAll)])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const by = inAll.length > 0 && apart ? inAll : differing
  // Every frame is the only one of its panel: e.g. one bar frame per panel.
  const alone = numbers.every((n) => n === 1)
  return frames.map((frame, i) => {
    if (by.length === 0) {
      return alone ? '' : t('charts.frameNumber', { number: numbers[i] })
    }
    return label(frame, by)
  })
}

// The columns a reduce or a combine with functions makes from the values of
// a metric (in step with `reduceFunctions` and `combineFunctions` of the
// chart editor's catalogue, and `function_columns` in
// track-record-core::chart::eval).
const functionColumns = new Set([
  'mean',
  'median',
  'min',
  'max',
  'sum',
  'stddev',
  'ci_low',
  'ci_high',
  'geomean',
  'first',
  'last',
  'count',
  'n',
  'n_no_value',
])

/** True if column `name` is made by a function from a metric's values. */
function isFunctionColumn(name: string): boolean {
  return functionColumns.has(name) || /^p\d+(\.\d+)?$/.test(name)
}

/**
 * True if the frames come from a combine of matched frames: they carry
 * attributes of a partner (`b.metric`), and their columns are computed by
 * expressions, not of the metric of `a`.
 */
function combinedFromPartners(frames: readonly ChartFrame[]): boolean {
  return frames.some((f) =>
    Object.keys(f.attributes).some((name) => name !== 'metric' && name.endsWith('.metric')),
  )
}

/**
 * The name of an axis: the metric for its column `y`, `mean of load_time`
 * for a column that a function made of a metric, the x-dimension of a
 * series for `x`, or the name of the column or attribute; with the unit.
 * Columns a combine computes from matched frames go by their own name.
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
  } else if (
    column &&
    (role === 'y' || isFunctionColumn(role)) &&
    !combinedFromPartners(frames)
  ) {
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
