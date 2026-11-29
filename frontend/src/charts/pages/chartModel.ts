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
