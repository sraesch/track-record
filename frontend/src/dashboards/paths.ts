/** The list of dashboards. */
export const dashboardsPath = '/dashboards'

/** URL of a dashboard; `query` carries the values of its variables (FR-21). */
export const dashboardHref = (id: number, query = '') =>
  `/dashboards/${id}${query}`

/** The URL parameter that opens a dashboard for editing. */
export const editParam = 'edit'
