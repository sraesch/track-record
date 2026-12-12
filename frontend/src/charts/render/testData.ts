// Results of chart runs for the tests of the renderer.
import i18n from '../../i18n'
import type { ChartColors } from '../colors'
import type {
  AttrJson,
  ChartFrame,
  ChartGroup,
  ChartTree,
  KeyValue,
} from './data'
import type { RenderContext } from './labels'
import {
  resolveVisualization,
  type Visualization,
  type VisualizationNode,
} from './spec'

export const colors: ChartColors = {
  fontFamily: 'sans',
  text: '#text',
  secondaryText: '#secondary',
  divider: '#divider',
  axis: '#axis',
  surface: '#surface',
  lines: ['#c1', '#c2', '#c3'],
}

export const t = i18n.t.bind(i18n)

export const ctx: RenderContext = { colors, t }

type Attr = unknown | AttrJson

function attrs(list: Record<string, Attr>): Record<string, AttrJson> {
  return Object.fromEntries(
    Object.entries(list).map(([name, value]) => [
      name,
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      'value' in value
        ? (value as AttrJson)
        : { value },
    ]),
  )
}

/**
 * A frame: `columns` as `name`, `name:unit` or `name:unit:dimension`, one
 * row of values per point, and attributes of points where they differ from
 * the frame.
 */
export function frame(
  attributes: Record<string, Attr>,
  columns: string[],
  rows: (number | null)[][],
  points: Record<string, Attr>[] = [],
): ChartFrame {
  return {
    attributes: attrs(attributes),
    columns: columns.map((c) => {
      const [name, unit = '', dimension] = c.split(':')
      return { name: name!, unit, ...(dimension ? { dimension } : {}) }
    }),
    points: rows.map((values, i) => ({
      values,
      ...(points[i] ? { attributes: attrs(points[i]) } : {}),
    })),
  }
}

export function key(list: Record<string, unknown>): KeyValue[] {
  return Object.entries(list).map(([name, value]) => ({ name, value }))
}

export function group(k: Record<string, unknown>, tree: ChartTree): ChartGroup {
  return { key: key(k), tree }
}

export const frames = (...list: ChartFrame[]): ChartTree => ({ frames: list })
export const groups = (...list: ChartGroup[]): ChartTree => ({ groups: list })

/** A bound visualization from the settings of its node. */
export function viz<T extends Visualization['type']>(
  node: { type: T } & Record<string, unknown>,
): Extract<Visualization, { type: T }> {
  return resolveVisualization({
    id: 'chart',
    ...node,
  } as unknown as VisualizationNode) as Extract<Visualization, { type: T }>
}

/** The trend of docs/rest/chart-spec.md after a reduce: a point per run. */
export function trendFrame(
  device: string,
  means: (number | null)[],
  extra: Record<string, Attr> = {},
): ChartFrame {
  return frame(
    { 'device.name': device, metric: 'load_time', ...extra },
    ['mean:ms', 'n', 'n_no_value'],
    means.map((m) => [m, m === null ? 0 : 3, m === null ? 3 : 0]),
    means.map((_, i) => ({
      'run.id': `r${i + 1}`,
      'run.started_at': `2026-11-0${i + 1}T10:00:00Z`,
      'sut.id': i < 2 ? 1 : 2,
    })),
  )
}
