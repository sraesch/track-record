// What the editor knows about each node type (ADR 0022, "Nodes",
// "Visualizations", "Format 1"): its family, its inputs, the settings a
// new node starts with, and per setting the field that edits it and the
// variables that can stand for it. In step with `NodeKind::visit` and the
// settings structs in track-record-core::chart::spec.
import type { VariableType } from '../../variables/variables'
import type { NodeType } from './types'

export type Family = 'source' | 'arrange' | 'merge' | 'visualization'

/** What a variable that stands for a setting must be. */
export type VarExpect =
  | { type: VariableType; list: boolean }
  /** A text, number, boolean or time (a condition's value). */
  | 'value'

/** Which column or attribute a role takes. */
export type RoleAccepts = 'column' | 'attribute' | 'any'

export type FieldKind =
  | { kind: 'metric' }
  | { kind: 'runFilter' }
  | { kind: 'text' }
  | { kind: 'boolean' }
  | { kind: 'number'; integer?: boolean; min?: number; max?: number }
  | { kind: 'choice'; options: readonly ChoiceOption[] }
  | { kind: 'attrList'; columns?: boolean }
  | { kind: 'role'; accepts: RoleAccepts }
  | { kind: 'levels' }
  | { kind: 'flattenLevels' }
  | { kind: 'conditions' }
  | { kind: 'sortKeys' }
  | { kind: 'functions'; allowed: readonly string[] }
  | { kind: 'expression' }
  | { kind: 'identifier' }
  | { kind: 'combine' }
  | { kind: 'matchKey' }
  | { kind: 'axes'; roles: readonly SettingName[] }

/** The settings the forms edit (the keys of the settings structs). */
export type SettingName =
  | 'metric'
  | 'filter'
  | 'unit'
  | 'x_unit'
  | 'include_warmup'
  | 'on'
  | 'conditions'
  | 'name'
  | 'expression'
  | 'by'
  | 'except'
  | 'levels'
  | 'target'
  | 'runs'
  | 'points'
  | 'from'
  | 'to'
  | 'interp'
  | 'key'
  | 'unmatched'
  | 'column'
  | 'functions'
  | 'confidence'
  | 'combine'
  | 'x'
  | 'y'
  | 'low'
  | 'high'
  | 'marks'
  | 'annotations'
  | 'axes'
  | 'category'
  | 'value'
  | 'compare'
  | 'columns'
  | 'across'
  | 'differs'

/** Values of the settings that are a choice. */
export type ChoiceOption =
  | 'frames'
  | 'points'
  | 'groups'
  | 'linear'
  | 'step'
  | 'drop'
  | 'keep'

export type FieldSpec = {
  /**
   * The key of the setting in the node; `combine` and `key` stand for
   * several settings that one field edits.
   */
  name: SettingName
  required: boolean
  field: FieldKind
  /** The variables that can stand for it; none if it takes no variable. */
  variable?: VarExpect
}

export type Inputs = 'none' | 'one' | 'named'

export type NodeTypeInfo = {
  type: NodeType
  family: Family
  inputs: Inputs
  /** Settings of a new node. */
  initial: () => Record<string, unknown>
  fields: readonly FieldSpec[]
}

export const reduceFunctions = [
  'mean',
  'median',
  'min',
  'max',
  'sum',
  'stddev',
  'percentile',
  'ci_low',
  'ci_high',
  'geomean',
  'first',
  'last',
  'count',
] as const

export const combineFunctions = [
  'mean',
  'median',
  'min',
  'max',
  'sum',
  'percentile',
  'count',
] as const

export const conditionOps = [
  '=',
  '!=',
  'in',
  'not in',
  '<',
  '<=',
  '>',
  '>=',
  'exists',
] as const

const attr: VarExpect = { type: 'attribute', list: false }
const attrs: VarExpect = { type: 'attribute', list: true }
const text: VarExpect = { type: 'text', list: false }
const number: VarExpect = { type: 'number', list: false }

const role = (
  name: SettingName,
  required: boolean,
  accepts: RoleAccepts,
): FieldSpec => ({ name, required, field: { kind: 'role', accepts }, variable: attr })

const levels: FieldSpec = { name: 'levels', required: false, field: { kind: 'levels' } }
const axes = (...roles: SettingName[]): FieldSpec => ({
  name: 'axes',
  required: false,
  field: { kind: 'axes', roles },
})

const types: readonly NodeTypeInfo[] = [
  {
    type: 'source',
    family: 'source',
    inputs: 'none',
    initial: () => ({ metric: '', filter: { latest_runs: 10 } }),
    fields: [
      {
        name: 'metric',
        required: true,
        field: { kind: 'metric' },
        variable: { type: 'metric', list: false },
      },
      {
        name: 'filter',
        required: false,
        field: { kind: 'runFilter' },
        variable: { type: 'run_filter', list: false },
      },
      { name: 'unit', required: false, field: { kind: 'text' }, variable: text },
      { name: 'x_unit', required: false, field: { kind: 'text' }, variable: text },
      {
        name: 'include_warmup',
        required: false,
        field: { kind: 'boolean' },
        variable: { type: 'boolean', list: false },
      },
    ],
  },
  {
    type: 'filter',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({ conditions: [] }),
    fields: [
      {
        name: 'on',
        required: false,
        field: { kind: 'choice', options: ['frames', 'points'] },
      },
      { name: 'conditions', required: true, field: { kind: 'conditions' } },
    ],
  },
  {
    type: 'derive',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({ name: 'value', expression: '' }),
    fields: [
      { name: 'name', required: true, field: { kind: 'identifier' } },
      { name: 'expression', required: true, field: { kind: 'expression' } },
      { name: 'unit', required: false, field: { kind: 'text' } },
    ],
  },
  {
    type: 'group',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({ by: [] }),
    fields: [
      { name: 'by', required: true, field: { kind: 'attrList' }, variable: attrs },
      { name: 'except', required: false, field: { kind: 'attrList' }, variable: attrs },
    ],
  },
  {
    type: 'flatten',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({}),
    fields: [{ name: 'levels', required: false, field: { kind: 'flattenLevels' } }],
  },
  {
    type: 'sort',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({ by: [] }),
    fields: [
      {
        name: 'target',
        required: false,
        field: { kind: 'choice', options: ['frames', 'groups', 'points'] },
      },
      { name: 'by', required: true, field: { kind: 'sortKeys' } },
    ],
  },
  {
    type: 'select_latest',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({}),
    fields: [
      {
        name: 'runs',
        required: false,
        field: { kind: 'number', integer: true, min: 1 },
        variable: number,
      },
      {
        name: 'target',
        required: false,
        field: { kind: 'choice', options: ['frames', 'points'] },
      },
    ],
  },
  {
    type: 'resample',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({}),
    fields: [
      {
        name: 'points',
        required: false,
        field: { kind: 'number', integer: true, min: 2, max: 10000 },
        variable: number,
      },
      { name: 'from', required: false, field: { kind: 'number' }, variable: number },
      { name: 'to', required: false, field: { kind: 'number' }, variable: number },
      {
        name: 'interp',
        required: false,
        field: { kind: 'choice', options: ['linear', 'step'] },
        variable: text,
      },
    ],
  },
  {
    type: 'match',
    family: 'merge',
    inputs: 'named',
    initial: () => ({}),
    fields: [
      { name: 'key', required: false, field: { kind: 'matchKey' } },
      {
        name: 'unmatched',
        required: false,
        field: { kind: 'choice', options: ['drop', 'keep'] },
      },
    ],
  },
  {
    type: 'reduce',
    family: 'merge',
    inputs: 'one',
    initial: () => ({ functions: ['mean'] }),
    fields: [
      { name: 'column', required: false, field: { kind: 'role', accepts: 'column' }, variable: attr },
      {
        name: 'functions',
        required: false,
        field: { kind: 'functions', allowed: reduceFunctions },
      },
      {
        name: 'confidence',
        required: false,
        field: { kind: 'number', min: 0, max: 1 },
        variable: number,
      },
    ],
  },
  {
    type: 'concatenate',
    family: 'merge',
    inputs: 'one',
    initial: () => ({}),
    fields: [],
  },
  {
    type: 'combine',
    family: 'merge',
    inputs: 'one',
    initial: () => ({ functions: ['mean'] }),
    fields: [{ name: 'combine', required: true, field: { kind: 'combine' } }],
  },
  {
    type: 'line',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ x: '', y: '' }),
    fields: [
      role('x', true, 'any'),
      role('y', true, 'column'),
      role('low', false, 'column'),
      role('high', false, 'column'),
      { name: 'marks', required: false, field: { kind: 'attrList' }, variable: attrs },
      { name: 'annotations', required: false, field: { kind: 'boolean' } },
      levels,
      axes('x', 'y'),
    ],
  },
  {
    type: 'scatter',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ x: '', y: '' }),
    fields: [role('x', true, 'any'), role('y', true, 'any'), levels, axes('x', 'y')],
  },
  {
    type: 'bar',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ category: '', value: '' }),
    fields: [
      role('category', true, 'any'),
      role('value', true, 'column'),
      role('low', false, 'column'),
      role('high', false, 'column'),
      levels,
      axes('category', 'value'),
    ],
  },
  {
    type: 'box',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ category: '', value: '' }),
    fields: [
      role('category', true, 'any'),
      role('value', true, 'column'),
      levels,
      axes('category', 'value'),
    ],
  },
  {
    type: 'heatmap',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ x: '', y: '', value: '' }),
    fields: [
      role('x', true, 'any'),
      role('y', true, 'any'),
      role('value', true, 'column'),
      levels,
      axes('x', 'y', 'value'),
    ],
  },
  {
    type: 'value',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ value: '' }),
    fields: [role('value', true, 'column'), role('compare', false, 'column'), levels, axes('value')],
  },
  {
    type: 'table',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ columns: [] }),
    fields: [
      {
        name: 'columns',
        required: true,
        field: { kind: 'attrList', columns: true },
        variable: attrs,
      },
      role('across', false, 'attribute'),
      { name: 'differs', required: false, field: { kind: 'attrList' }, variable: attrs },
      levels,
    ],
  },
]

export const nodeTypes: readonly NodeType[] = types.map((t) => t.type)

export const families: readonly Family[] = ['source', 'arrange', 'merge', 'visualization']

const byType = new Map(types.map((t) => [t.type, t]))

export function isNodeType(type: unknown): type is NodeType {
  return typeof type === 'string' && byType.has(type as NodeType)
}

export function nodeTypeInfo(type: NodeType): NodeTypeInfo {
  const info = byType.get(type)
  if (!info) throw new Error(`unknown node type ${type}`)
  return info
}

export function isVisualization(type: NodeType): boolean {
  return nodeTypeInfo(type).family === 'visualization'
}

/** True if a variable of type `type` (a list if `list`) can stand for a setting. */
export function accepts(expect: VarExpect, type: VariableType, list: boolean): boolean {
  if (expect === 'value') {
    return ['text', 'number', 'boolean', 'time'].includes(type)
  }
  return expect.type === type && expect.list === list
}
