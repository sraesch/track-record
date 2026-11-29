// Pure helpers of the chart pages.
import type { Spec } from './queries'

/** Items whose title or description contains the search, ignoring case. */
export function matchesSearch(
  item: { title: string; description: string },
  search: string,
) {
  const needle = search.trim().toLowerCase()
  return (
    needle === '' ||
    item.title.toLowerCase().includes(needle) ||
    item.description.toLowerCase().includes(needle)
  )
}

/** Parses an id in a path; anything but a positive integer is none. */
export function parseId(text: string | undefined): number | undefined {
  return text !== undefined && /^[1-9]\d{0,14}$/.test(text)
    ? Number(text)
    : undefined
}

/** The built-in charts (FR-27), in the order the server lists them. */
export const builtinNames = ['trends', 'compare', 'series'] as const
export type BuiltinName = (typeof builtinNames)[number]

export function isBuiltinName(name: unknown): name is BuiltinName {
  return (builtinNames as readonly unknown[]).includes(name)
}

/** How a chart is addressed: the id of a saved one, the name of a built-in one. */
export type ChartKey = number | BuiltinName

/** Parses a chart in a path: an id or the name of a built-in chart. */
export function parseKey(text: string | undefined): ChartKey | undefined {
  return isBuiltinName(text) ? text : parseId(text)
}

type Keyed = { id?: number | null; builtin?: string | null }

/**
 * The key of a chart from the server: its built-in name, else its id;
 * undefined for a built-in chart this app does not know (a newer server).
 */
export function knownKey(chart: Keyed): ChartKey | undefined {
  if (isBuiltinName(chart.builtin)) return chart.builtin
  if (chart.builtin !== undefined && chart.builtin !== null) return undefined
  return typeof chart.id === 'number' ? chart.id : undefined
}

/** The key of a chart loaded by its key, which the app knows. */
export function keyOf(chart: Keyed): ChartKey {
  const key = knownKey(chart)
  if (key === undefined) throw new Error('a chart has an id or a built-in name')
  return key
}

/** A saved chart: it has an id and revisions, and can be changed. */
export type Saved<T> = T & { id: number; revision: number }

export function isSaved<T extends Keyed & { revision?: number | null }>(
  chart: T,
): chart is Saved<T> {
  return typeof chart.id === 'number' && typeof chart.revision === 'number'
}

/**
 * A spec to start from: a table of the latest runs of a metric that the
 * variable `metric` names.
 */
export const templateSpec: Spec = {
  format: 1,
  variables: [{ name: 'metric', type: 'metric' }],
  nodes: [
    {
      id: 'runs',
      type: 'source',
      metric: { var: 'metric' },
      filter: { latest_runs: 10 },
    },
    {
      id: 'chart',
      type: 'table',
      input: 'runs',
      columns: ['run.started_at', 'device.name', 'y'],
    },
  ],
}
