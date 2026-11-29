import type { ChartKey } from './chartModel'

/** The list of charts. */
export const chartsPath = '/charts'

/**
 * URL of a chart; `query` carries the values of its variables (FR-21). A
 * built-in chart has a page of its own (`/trends`).
 */
export const chartHref = (key: ChartKey, query = '') =>
  typeof key === 'string' ? `/${key}${query}` : `/charts/${key}${query}`

/** The editor of a new chart (FR-23). */
export const newChartPath = '/charts/new'

/** The editor of a new chart that starts as a copy of `key`. */
export const duplicateHref = (key: ChartKey) =>
  `${newChartPath}?from=${encodeURIComponent(String(key))}`

/** The editor of a saved chart. */
export const chartEditHref = (id: number) => `/charts/${id}/edit`
