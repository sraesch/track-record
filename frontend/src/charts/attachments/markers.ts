// Markers of attachments on a chart (FR-5, ADR 0030): a pin at the place of
// an attachment on x, at the height its line or dots have there. The server
// says where on x; the height is read from the drawn points of the
// attachment's sample.
import type { ChartColors } from '../colors'
import type { ChartElementEvent } from '../EChart'
import type { ScatterSeriesOption } from '../echarts'
import { escapeHtml } from '../render/labels'

/** The id of the series that draws the markers of attachments. */
export const attachmentSeriesId = 'attachments'

/** The marker: a circle of 14 on a stem of 2 down to the bottom of 28. */
const pinPath = 'path://M7,0A7,7,0,1,1,7,14A7,7,0,1,1,7,0ZM6,12H8V28H6Z'

/**
 * A marker: the attachment's id, where it is drawn, and its file name for
 * the tooltip of the axis.
 */
export type Marker = { id: string; x: number; y: number; label?: string }

/** How far from the mouse on x an attachment counts as near: of the x range. */
export const nearShare = 0.025

/** Attachments the tooltip of the axis lists at most. */
const nearMax = 3

/**
 * The markers near `x`, nearest first: within `tolerance` on x, each
 * attachment once, at most three.
 */
export function nearMarkers(
  markers: readonly Marker[],
  x: number,
  tolerance: number,
): Marker[] {
  const near = markers
    .filter((m) => Math.abs(m.x - x) <= tolerance)
    .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
  const byId = new Map<string, Marker>()
  for (const m of near) if (!byId.has(m.id)) byId.set(m.id, m)
  return [...byId.values()].slice(0, nearMax)
}

/** The span of the x values of markers and drawn points, 0 without any. */
export function xSpan(values: Iterable<number>): number {
  let min = Infinity
  let max = -Infinity
  for (const v of values) {
    if (!Number.isFinite(v)) continue
    if (v < min) min = v
    if (v > max) max = v
  }
  return max > min ? max - min : 0
}

/**
 * The part of a tooltip that lists the attachments near the mouse, with
 * their place, every text escaped; empty without any.
 */
export function nearAttachmentsHtml(
  near: readonly Marker[],
  heading: string,
  formatX: (x: number) => string,
): string {
  if (near.length === 0) return ''
  const rows = near.map(
    (m) => `<div>${escapeHtml(m.label ?? m.id)} <span style="opacity:0.7">${escapeHtml(formatX(m.x))}</span></div>`,
  )
  return `<div style="margin-top:6px;font-weight:600">${escapeHtml(heading)}</div>${rows.join('')}`
}

/** A drawn point; null where it has no place or no value. */
export type DrawnPoint = { x: number | null; y: number | null }

/**
 * The height of points at `x`: linear between the nearest points with a
 * value on either side, the nearest one's beyond the ends, null without
 * any.
 */
export function yAt(points: readonly DrawnPoint[], x: number): number | null {
  let below: { x: number; y: number } | null = null
  let above: { x: number; y: number } | null = null
  for (const p of points) {
    if (p.x === null || p.y === null) continue
    if (p.x <= x && (below === null || p.x > below.x)) below = { x: p.x, y: p.y }
    if (p.x >= x && (above === null || p.x < above.x)) above = { x: p.x, y: p.y }
  }
  if (below && above) {
    if (above.x === below.x) return below.y
    return below.y + ((above.y - below.y) * (x - below.x)) / (above.x - below.x)
  }
  return below?.y ?? above?.y ?? null
}

/**
 * The series of the markers: pins over the lines, left out of the
 * tooltip (the chart shows a card of the attachment instead). Each data
 * item is named after its attachment's id.
 */
export function attachmentSeries(
  markers: readonly Marker[],
  colors: ChartColors,
  name: string,
): ScatterSeriesOption {
  return {
    type: 'scatter',
    id: attachmentSeriesId,
    name,
    data: markers.map((m) => ({ name: m.id, value: [m.x, m.y] })),
    // A round head on a stem whose end is the point: a pin's thin tip
    // vanishes, and its head seems to float above the line.
    symbol: pinPath,
    symbolSize: [14, 28],
    symbolKeepAspect: true,
    symbolOffset: [0, '-50%'],
    color: colors.text,
    itemStyle: { borderColor: colors.surface, borderWidth: 1 },
    cursor: 'pointer',
    tooltip: { show: false },
    z: 10,
  }
}

/** The id of the attachment whose marker an event is on. */
export function markerAttachmentId(event: ChartElementEvent): string | undefined {
  if (event.seriesId !== attachmentSeriesId) return undefined
  const name = (event.data as { name?: unknown } | null)?.name
  return typeof name === 'string' ? name : undefined
}
