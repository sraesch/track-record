// Where the help explains each node type and each setting of the forms
// (ADR 0025). help.test.ts checks that every place exists in the help and
// that every setting of the catalogue has one.
import type { HelpPlace, HelpTopic } from '../../../help/helpTopics'
import { helpTopics } from '../../../help/helpTopics'
import type { SettingName } from '../model/catalogue'
import type { NodeType } from '../model/types'

/** The help page of each node type. */
export const nodeHelp: Record<NodeType, HelpTopic> = {
  source: 'sourceNode',
  filter: 'filterNode',
  derive: 'deriveNode',
  group: 'groupNode',
  flatten: 'flattenNode',
  sort: 'sortNode',
  select_latest: 'selectLatestNode',
  resample: 'resampleNode',
  match: 'matchNode',
  reduce: 'reduceNode',
  concatenate: 'concatenateNode',
  combine: 'combineNode',
  line: 'lineNode',
  scatter: 'scatterNode',
  bar: 'barNode',
  box: 'boxNode',
  heatmap: 'heatmapNode',
  value: 'valueNode',
  table: 'tableNode',
}

/**
 * What a form links to the help: a setting, or a part of a field that
 * edits several (the expressions of a combine, the inputs of a match).
 */
export type HelpKey = SettingName | 'expressions' | 'inputs'

/** The parts of a field that edits several settings, each with its own help. */
export const helpParts: Partial<Record<SettingName, readonly HelpKey[]>> = {
  combine: ['functions', 'column', 'expressions'],
}

/** A section of the node's own page (its slug), or a place elsewhere. */
type Entry = string | HelpPlace

/** Group levels of a visualization: one section for all of them. */
const levels: HelpPlace = { page: 'charts/groups-and-levels', section: 'choose-what-each-level-becomes' }
/** Axes of a visualization. */
const axes: HelpPlace = { page: 'charts/visualizations', section: 'axes' }

/**
 * The section that explains each setting, by node type. The sections are
 * the `###` headings under `## Settings` of the node's page (GitHub's
 * slugs); rename a heading only together with its entry here.
 */
export const settingHelp: Record<NodeType, Partial<Record<HelpKey, Entry>>> = {
  source: {
    metric: 'metric',
    filter: 'run-filter',
    include_warmup: 'include-warmup-samples',
    unit: 'unit-and-unit-of-x',
    x_unit: 'unit-and-unit-of-x',
  },
  filter: { conditions: 'conditions', on: 'applies-to' },
  derive: { name: 'name', expression: 'expression', unit: 'unit' },
  group: { by: 'by', except: 'except' },
  flatten: { levels: 'group-levels' },
  sort: { by: 'by', target: 'target' },
  select_latest: { runs: 'runs', target: 'target' },
  resample: { from: 'from-and-to', to: 'from-and-to', points: 'points', interp: 'interpolation' },
  match: { inputs: 'inputs', key: 'key', unmatched: 'frames-without-a-partner' },
  reduce: { column: 'column', functions: 'functions', confidence: 'confidence' },
  concatenate: {},
  combine: { functions: 'functions', column: 'column', expressions: 'expressions' },
  line: {
    x: 'x-and-y',
    y: 'x-and-y',
    low: 'low-and-high',
    high: 'low-and-high',
    marks: 'mark-changes-of',
    annotations: 'show-annotations',
    attachments: 'show-attachments',
    levels,
    axes,
  },
  scatter: { x: 'x-and-y', y: 'x-and-y', attachments: 'show-attachments', levels, axes },
  bar: { category: 'category', value: 'value', low: 'low-and-high', high: 'low-and-high', levels, axes },
  box: { category: 'category', value: 'value', levels, axes },
  heatmap: { x: 'x-and-y', y: 'x-and-y', value: 'value', levels, axes },
  value: { value: 'value', compare: 'compare-with', levels, axes },
  table: {
    columns: 'columns',
    across: 'across',
    differs: 'mark-differences-to-the-partner-in',
    levels: 'group-levels',
  },
}

/** The place in the help that explains a setting of a node type, if there is one. */
export function settingHelpPlace(type: NodeType, key: HelpKey): HelpPlace | undefined {
  const entry = settingHelp[type][key]
  if (entry === undefined) return undefined
  if (typeof entry !== 'string') return entry
  return { page: helpTopics[nodeHelp[type]].page, section: entry }
}
