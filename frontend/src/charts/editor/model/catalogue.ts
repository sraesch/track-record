// What the editor knows about each node type (docs/rest/chart-spec.md, "Nodes",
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
  | { kind: 'number'; integer?: boolean; min?: number; max?: number; default?: number }
  | { kind: 'choice'; options: readonly ChoiceOption[] }
  | { kind: 'attrList'; columns?: boolean }
  | { kind: 'role'; accepts: RoleAccepts }
  /** `panelsOnly`: a heatmap colors by its value, so levels only become panels. */
  | { kind: 'levels'; panelsOnly?: boolean }
  | { kind: 'flattenLevels' }
  | { kind: 'conditions' }
  | { kind: 'sortKeys' }
  | { kind: 'functions'; allowed: readonly string[] }
  | { kind: 'expression' }
  | { kind: 'identifier' }
  | { kind: 'combine' }
  | { kind: 'matchKey' }
  | {
      kind: 'axes'
      roles: readonly SettingName[]
      /** Roles on a category axis, which has no log scale. */
      categories: readonly SettingName[]
    }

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
  | 'attachments'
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

/**
 * Groups of optional settings, which a node on the canvas shows as
 * sections that open and close (required settings are always shown).
 */
export type SectionName =
  | 'runs'
  | 'units'
  | 'scope'
  | 'key'
  | 'levels'
  | 'range'
  | 'grid'
  | 'matching'
  | 'statistics'
  | 'band'
  | 'marks'
  | 'comparison'
  | 'layout'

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
  /** The section of an optional setting on the canvas. */
  section?: SectionName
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
  section?: SectionName,
): FieldSpec => ({
  name,
  required,
  field: { kind: 'role', accepts },
  variable: attr,
  ...(section ? { section } : {}),
})

const levels: FieldSpec = {
  name: 'levels',
  required: false,
  field: { kind: 'levels' },
  section: 'layout',
}
/** Show the attachments of the samples on a line or scatter (ADR 0030). */
const attachments: FieldSpec = {
  name: 'attachments',
  required: false,
  field: { kind: 'boolean' },
  section: 'marks',
}
const axes = (roles: SettingName[], categories: SettingName[] = []): FieldSpec => ({
  name: 'axes',
  required: false,
  field: { kind: 'axes', roles, categories },
  section: 'layout',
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
        section: 'runs',
      },
      {
        name: 'include_warmup',
        required: false,
        field: { kind: 'boolean' },
        variable: { type: 'boolean', list: false },
        section: 'runs',
      },
      { name: 'unit', required: false, field: { kind: 'text' }, variable: text, section: 'units' },
      { name: 'x_unit', required: false, field: { kind: 'text' }, variable: text, section: 'units' },
    ],
  },
  {
    type: 'filter',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({ conditions: [] }),
    fields: [
      { name: 'conditions', required: true, field: { kind: 'conditions' } },
      {
        name: 'on',
        required: false,
        field: { kind: 'choice', options: ['frames', 'points'] },
        section: 'scope',
      },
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
      { name: 'unit', required: false, field: { kind: 'text' }, section: 'units' },
    ],
  },
  {
    type: 'group',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({ by: [] }),
    fields: [
      { name: 'by', required: true, field: { kind: 'attrList' }, variable: attrs },
      {
        name: 'except',
        required: false,
        field: { kind: 'attrList' },
        variable: attrs,
        section: 'key',
      },
    ],
  },
  {
    type: 'flatten',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({}),
    fields: [
      { name: 'levels', required: false, field: { kind: 'flattenLevels' }, section: 'levels' },
    ],
  },
  {
    type: 'sort',
    family: 'arrange',
    inputs: 'one',
    initial: () => ({ by: [] }),
    fields: [
      { name: 'by', required: true, field: { kind: 'sortKeys' } },
      {
        name: 'target',
        required: false,
        field: { kind: 'choice', options: ['frames', 'groups', 'points'] },
        section: 'scope',
      },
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
        field: { kind: 'number', integer: true, min: 1, default: 1 },
        variable: number,
        section: 'scope',
      },
      {
        name: 'target',
        required: false,
        field: { kind: 'choice', options: ['frames', 'points'] },
        section: 'scope',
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
        name: 'from',
        required: false,
        field: { kind: 'number' },
        variable: number,
        section: 'range',
      },
      { name: 'to', required: false, field: { kind: 'number' }, variable: number, section: 'range' },
      {
        name: 'points',
        required: false,
        field: { kind: 'number', integer: true, min: 2, max: 10000, default: 200 },
        variable: number,
        section: 'grid',
      },
      {
        name: 'interp',
        required: false,
        field: { kind: 'choice', options: ['linear', 'step'] },
        variable: text,
        section: 'grid',
      },
    ],
  },
  {
    type: 'match',
    family: 'merge',
    inputs: 'named',
    initial: () => ({}),
    fields: [
      { name: 'key', required: false, field: { kind: 'matchKey' }, section: 'matching' },
      {
        name: 'unmatched',
        required: false,
        field: { kind: 'choice', options: ['drop', 'keep'] },
        section: 'matching',
      },
    ],
  },
  {
    type: 'reduce',
    family: 'merge',
    inputs: 'one',
    initial: () => ({ functions: ['mean'] }),
    fields: [
      role('column', false, 'column', 'statistics'),
      {
        name: 'functions',
        required: false,
        field: { kind: 'functions', allowed: reduceFunctions },
        section: 'statistics',
      },
      {
        name: 'confidence',
        required: false,
        field: { kind: 'number', min: 0, max: 1, default: 0.95 },
        variable: number,
        section: 'statistics',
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
      role('low', false, 'column', 'band'),
      role('high', false, 'column', 'band'),
      {
        name: 'marks',
        required: false,
        field: { kind: 'attrList' },
        variable: attrs,
        section: 'marks',
      },
      { name: 'annotations', required: false, field: { kind: 'boolean' }, section: 'marks' },
      attachments,
      levels,
      axes(['x', 'y']),
    ],
  },
  {
    type: 'scatter',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ x: '', y: '' }),
    fields: [role('x', true, 'any'), role('y', true, 'any'), attachments, levels, axes(['x', 'y'])],
  },
  {
    type: 'bar',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ category: '', value: '' }),
    fields: [
      role('category', true, 'any'),
      role('value', true, 'column'),
      role('low', false, 'column', 'band'),
      role('high', false, 'column', 'band'),
      levels,
      axes(['category', 'value'], ['category']),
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
      axes(['category', 'value'], ['category']),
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
      { ...levels, field: { kind: 'levels', panelsOnly: true } },
      axes(['x', 'y', 'value'], ['x', 'y']),
    ],
  },
  {
    type: 'value',
    family: 'visualization',
    inputs: 'one',
    initial: () => ({ value: '' }),
    fields: [
      role('value', true, 'column'),
      role('compare', false, 'column', 'comparison'),
      levels,
      axes(['value']),
    ],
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
      role('across', false, 'attribute', 'comparison'),
      {
        name: 'differs',
        required: false,
        field: { kind: 'attrList' },
        variable: attrs,
        section: 'comparison',
      },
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

/** A section of optional settings of a node, in the order of its fields. */
export type Section = { name: SectionName; fields: FieldSpec[] }

/**
 * How a node on the canvas lays out its settings: the required ones
 * always shown, the optional ones in sections that open and close.
 */
export function nodeLayout(type: NodeType): { required: FieldSpec[]; sections: Section[] } {
  const required: FieldSpec[] = []
  const sections: Section[] = []
  for (const field of nodeTypeInfo(type).fields) {
    if (field.required || !field.section) {
      required.push(field)
      continue
    }
    const section = sections.find((s) => s.name === field.section)
    if (section) section.fields.push(field)
    else sections.push({ name: field.section, fields: [field] })
  }
  return { required, sections }
}

/**
 * Settings that are edited in the node on the canvas; the others (lists,
 * expressions, the run filter, axes) show a summary there and are edited
 * in a dialog.
 */
export function editedInNode(kind: FieldKind['kind']): boolean {
  return ['text', 'identifier', 'boolean', 'number', 'choice', 'role', 'levels', 'flattenLevels'].includes(kind)
}
