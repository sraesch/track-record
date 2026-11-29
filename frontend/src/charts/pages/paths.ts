import type { ChartKey } from './chartModel'

/** The list of charts. */
export const chartsPath = '/charts'

/**
 * URL of a chart; `query` carries the values of its variables (FR-21). A
 * built-in chart has a page of its own (`/trends`).
 */
export const chartHref = (key: ChartKey, query = '') =>
  typeof key === 'string' ? `/${key}${query}` : `/charts/${key}${query}`
