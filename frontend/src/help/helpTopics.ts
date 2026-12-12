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

/** A place in the help: a page and a section of it. */
export type HelpPlace = { page: string; section?: string }

/** The places in the help that views link to, by name. */
export const helpTopics = {
  start: { page: '' },
  glossary: { page: 'glossary' },
  gettingStarted: { page: 'getting-started' },
  connectHarness: { page: 'getting-started', section: 'connect-the-benchmark-harness' },
  runs: { page: 'runs' },
  run: { page: 'runs/run' },
  caseExecution: { page: 'runs/case-execution' },
  attachments: { page: 'runs/attachments' },
  builtInCharts: { page: 'built-in-charts' },
  trends: { page: 'built-in-charts/trends' },
  compare: { page: 'built-in-charts/compare' },
  series: { page: 'built-in-charts/series' },
  charts: { page: 'charts' },
  savedCharts: { page: 'charts/saved-charts' },
  chartPage: { page: 'charts/saved-charts', section: 'a-charts-page' },
  chartEditor: { page: 'charts/editor' },
  dashboards: { page: 'dashboards' },
  editDashboard: { page: 'dashboards', section: 'edit-a-dashboard' },
  apiTokens: { page: 'api-tokens' },
  connectClient: { page: 'api-tokens', section: 'connect-a-client' },
  suites: { page: 'suites-and-scenarios' },
  metrics: { page: 'metrics' },
  unitCatalogue: { page: 'metrics', section: 'the-unit-catalogue' },
  derivedMetrics: { page: 'derived-metrics' },
  expressionLanguage: { page: 'expression-language' },
  aliases: { page: 'aliases' },
  restApi: { page: 'rest-api' },
  chartSpec: { page: 'rest-api/chart-spec' },
  sourceNode: { page: 'charts/nodes/source' },
  filterNode: { page: 'charts/nodes/filter' },
  deriveNode: { page: 'charts/nodes/derive' },
  groupNode: { page: 'charts/nodes/group' },
  flattenNode: { page: 'charts/nodes/flatten' },
  sortNode: { page: 'charts/nodes/sort' },
  selectLatestNode: { page: 'charts/nodes/select-latest' },
  resampleNode: { page: 'charts/nodes/resample' },
  matchNode: { page: 'charts/nodes/match' },
  reduceNode: { page: 'charts/nodes/reduce' },
  concatenateNode: { page: 'charts/nodes/concatenate' },
  combineNode: { page: 'charts/nodes/combine' },
  lineNode: { page: 'charts/nodes/line' },
  scatterNode: { page: 'charts/nodes/scatter' },
  barNode: { page: 'charts/nodes/bar' },
  boxNode: { page: 'charts/nodes/box' },
  heatmapNode: { page: 'charts/nodes/heatmap' },
  valueNode: { page: 'charts/nodes/value' },
  tableNode: { page: 'charts/nodes/table' },
  groupsAndLevels: { page: 'charts/groups-and-levels' },
  visualizations: { page: 'charts/visualizations' },
  chartVariables: { page: 'charts/variables' },
  variableInSetting: { page: 'charts/variables', section: 'use-a-variable-in-a-setting' },
} as const satisfies Record<string, HelpPlace>

export type HelpTopic = keyof typeof helpTopics

/** The URL of a topic, or of a place given by its page and section. */
export function topicUrl(topic: HelpTopic | HelpPlace): string {
  const { page, section } = typeof topic === 'string' ? (helpTopics[topic] as HelpPlace) : topic
  return helpUrl(page, section)
}
