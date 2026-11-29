/** The list of charts. */
export const chartsPath = '/charts'

/** URL of a chart; `query` carries the values of its variables (FR-21). */
export const chartHref = (id: number, query = '') => `/charts/${id}${query}`
