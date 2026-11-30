// The spec of a chart as the editor changes it (ADR 0022, "Spec" and
// "Format 1"; ADR 0024). Settings sit flat on a node, as the server reads
// them; the editor keeps what it does not know as it is.
import type { components } from '../../../api/schema'
import type { Variable } from '../../variables/variables'

export type { Variable }

export type NodeType =
  | 'source'
  | 'filter'
  | 'derive'
  | 'group'
  | 'flatten'
  | 'sort'
  | 'select_latest'
  | 'resample'
  | 'match'
  | 'reduce'
  | 'concatenate'
  | 'combine'
  | 'line'
  | 'scatter'
  | 'bar'
  | 'box'
  | 'heatmap'
  | 'value'
  | 'table'

/** Where the editor shows a node; evaluation ignores it. */
export type Position = { x: number; y: number }

/** A node: its envelope and its settings, flat. */
export type SpecNode = {
  id: string
  type: NodeType
  /** The one input of every node but sources and matches. */
  input?: string
  /** The named inputs of a match: name → node id; `a` is the first. */
  inputs?: Record<string, string>
  position?: Position
  [setting: string]: unknown
}

/** The keys of a node that are not settings. */
export const envelopeKeys = ['id', 'type', 'input', 'inputs', 'position'] as const

export type EditorSpec = {
  /** 1; another one is kept, so that validation reports it. */
  format: number
  variables?: Variable[]
  nodes: SpecNode[]
}

export type ChartProblem = components['schemas']['ChartProblem']
export type ChartValidation = components['schemas']['ChartValidation']
export type NodeShape = components['schemas']['NodeShape']
export type LevelShape = components['schemas']['LevelShape']
export type ColumnShape = components['schemas']['ColumnShape']

/** A setting given by a variable. */
export type Var = { var: string }

export function isVar(value: unknown): value is Var {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    typeof (value as { var?: unknown }).var === 'string'
  )
}

export const emptySpec = (): EditorSpec => ({ format: 1, nodes: [] })
