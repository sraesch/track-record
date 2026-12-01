// Deep links from views of the app into the help (ADR 0025). Kept apart
// from content.ts, which bundles every page: importing this costs nothing.
// helpTopics.test.ts checks that each topic's page and section exist.

/** Where the help lives in the app. */
export const helpRoot = '/help'

/** The URL of a help page, with a section to scroll to. */
export function helpUrl(path: string, section?: string): string {
  const base = path ? `${helpRoot}/${path}` : helpRoot
  return section ? `${base}#${section}` : base
}

type Topic = { page: string; section?: string }

/** The places in the help that views link to, by name. */
export const helpTopics = {
  start: { page: '' },
  glossary: { page: 'glossary' },
  charts: { page: 'charts' },
  sourceNode: { page: 'charts/nodes/source' },
  sourceRunFilter: { page: 'charts/nodes/source', section: 'run-filter' },
  sourceMetric: { page: 'charts/nodes/source', section: 'metric' },
} as const satisfies Record<string, Topic>

export type HelpTopic = keyof typeof helpTopics

/** The URL of a topic. */
export function topicUrl(topic: HelpTopic): string {
  const { page, section } = helpTopics[topic] as Topic
  return helpUrl(page, section)
}
