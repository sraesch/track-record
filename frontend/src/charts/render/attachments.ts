// Where the attachments of a line or scatter are drawn (ADR 0030,
// docs/rest/chart-spec.md, "Visualizations"): the server gives each its
// places on x, by the x-dimension and unit of the column; here they go on
// the lines or dots of their sample, at the height those have there.
import type { ChartColors } from '../colors'
import type { ScatterSeriesOption } from '../echarts'
import {
  attachmentSeries,
  type Marker,
  nearShare,
  xSpan,
  yAt,
} from '../attachments/markers'
import type { ChartAttachment } from '../run/stream'
import { type AxisInfo, place } from './axes'
import { type ChartFrame, pointAttribute } from './data'
import type { Panel } from './layout'

/**
 * The markers of `attachments` on the frames of a panel: for each frame
 * whose `x` (the role, a column) keeps a dimension, the attachments of the
 * samples of its points with a place of that dimension and unit, at the
 * height `yOf` gives the points of the sample.
 */
export function attachmentMarkers(
  panel: Panel,
  xRole: string,
  x: AxisInfo,
  attachments: readonly ChartAttachment[],
  yOf: (frame: ChartFrame, i: number) => number | null,
): Marker[] {
  const out: Marker[] = []
  for (const { frame } of panel.series) {
    const column = frame.columns.find((c) => c.name === xRole)
    if (!column?.dimension) continue
    // The points of each sample, where they are drawn.
    const bySample = new Map<unknown, { x: number | null; y: number | null }[]>()
    for (let i = 0; i < frame.points.length; i++) {
      const sample = pointAttribute(frame, i, 'sample.id')?.value
      if (sample === undefined || sample === null) continue
      const placed = place(x, frame, i, xRole)
      const list = bySample.get(sample) ?? []
      list.push({ x: placed.at, y: placed.at === null ? null : yOf(frame, i) })
      bySample.set(sample, list)
    }
    for (const { attachment, places } of attachments) {
      const points = bySample.get(attachment.sample_id)
      if (!points) continue
      const at = places.find(
        (p) => p.dimension === column.dimension && p.unit === column.unit,
      )
      if (!at || (x.log && at.x <= 0)) continue
      const y = yAt(points, at.x)
      if (y !== null) out.push({ id: attachment.id, x: at.x, y, label: attachment.file_name })
    }
  }
  return out
}

/**
 * How far from the mouse on x a marker of the panel counts as near: a share
 * of the range of x the panel draws.
 */
export function nearTolerance(
  panel: Panel,
  xRole: string,
  x: AxisInfo,
): number {
  const xs = panel.series.flatMap(({ frame }) =>
    frame.points.map((_, i) => place(x, frame, i, xRole).at ?? Number.NaN),
  )
  return nearShare * xSpan(xs)
}

/** The series of the markers of a panel, if it has any. */
export function attachmentLayer(
  markers: readonly Marker[],
  colors: ChartColors,
  name: string,
): ScatterSeriesOption[] {
  return markers.length > 0 ? [attachmentSeries(markers, colors, name)] : []
}
