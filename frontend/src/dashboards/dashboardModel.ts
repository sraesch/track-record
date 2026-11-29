// A dashboard while it is edited (FR-25, ADR 0022): its variables and
// placements as the editor holds them, and turning them back into what
// the server saves.
import {
  type Draft,
  draftOf,
  emptyDraft,
  parseDraft,
  type VarError,
  type Variable,
  type VariableType,
} from '../charts/variables/variables'
import {
  type DashboardVariable,
  isVarRef,
  type Placement,
} from './placement'
import type { Dashboard } from './queries'

/** A dashboard variable in the editor; `key` stays while it is renamed. */
export type VarRow = {
  key: number
  name: string
  type: VariableType
  list: boolean
  hasDefault: boolean
  /** The default as the value inputs edit it. */
  draft: Draft
}

/**
 * A placement in the editor. `uid` stays while others are added or
 * removed. `refs` names the dashboard variables a chart variable takes by
 * the row's `key`, so they follow renames and never jump to another
 * variable; they become `{"var": name}` when the dashboard is saved.
 * `variables` keeps the literal values and references to variables the
 * dashboard does not have. `drafts` holds the fixed values typed for chart
 * variables; they become values when the dashboard is saved.
 */
export type EditorPlacement = Placement & {
  uid: number
  refs: Record<string, number>
  drafts: Record<string, Draft>
}

export type EditorDraft = {
  title: string
  description: string
  variables: VarRow[]
  placements: EditorPlacement[]
}

export const variableTypes: readonly VariableType[] = [
  'text',
  'number',
  'boolean',
  'time',
  'metric',
  'attribute',
  'run_filter',
]

/** Letters, digits, `_` and `-`: names that go into the URL as `v.<name>`. */
export const isVariableName = (name: string) => /^[A-Za-z0-9_-]+$/.test(name)

/** As a value input edits a variable of this row. */
export function rowVariable(row: VarRow): Variable {
  return { name: row.name, type: row.type, list: row.list }
}

export function varRow(variable: DashboardVariable, key: number): VarRow {
  const v = { ...variable, list: variable.list ?? false }
  return {
    key,
    name: v.name,
    type: v.type,
    list: v.list,
    hasDefault: v.default !== undefined,
    draft: v.default !== undefined ? draftOf(v, v.default) : emptyDraft(v),
  }
}

export function editorDraft(dashboard: Dashboard): EditorDraft {
  return {
    title: dashboard.title,
    description: dashboard.description,
    variables: dashboard.variables.map(varRow),
    placements: dashboard.placements.map((p, uid) => {
      const variables: Record<string, unknown> = {}
      const refs: Record<string, number> = {}
      for (const [name, value] of Object.entries(p.variables ?? {})) {
        const key = isVarRef(value)
          ? dashboard.variables.findIndex((v) => v.name === value.var)
          : -1
        if (key >= 0) refs[name] = key
        else variables[name] = value
      }
      return { chart: p.chart, layout: p.layout, variables, uid, refs, drafts: {} }
    }),
  }
}

/** What is wrong with a variable row. */
export type RowError =
  | { kind: 'name' }
  | { kind: 'duplicate' }
  | { kind: 'default'; error: VarError }

export function rowErrors(rows: readonly VarRow[]): Record<number, RowError> {
  const out: Record<number, RowError> = {}
  for (const row of rows) {
    if (!isVariableName(row.name)) out[row.key] = { kind: 'name' }
    else if (rows.some((r) => r.key !== row.key && r.name === row.name)) {
      out[row.key] = { kind: 'duplicate' }
    } else if (row.hasDefault) {
      const parsed = parseDraft(rowVariable(row), row.draft)
      if ('error' in parsed) {
        out[row.key] = { kind: 'default', error: parsed.error }
      }
    }
  }
  return out
}

/** The variables as the server saves them; undefined while one has errors. */
export function savedVariables(
  rows: readonly VarRow[],
): DashboardVariable[] | undefined {
  if (Object.keys(rowErrors(rows)).length > 0) return undefined
  return rows.map((row) => {
    const variable: DashboardVariable = { name: row.name, type: row.type }
    if (row.list) variable.list = true
    if (row.hasDefault) {
      const parsed = parseDraft(rowVariable(row), row.draft)
      if ('value' in parsed) variable.default = parsed.value
    }
    return variable
  })
}

/** How a placement gives a chart variable its value. */
export type Mapping =
  | { kind: 'auto' }
  /** The dashboard variable of the row with this key. */
  | { kind: 'var'; key: number }
  /** A dashboard variable the dashboard does not have (any more). */
  | { kind: 'missing'; name: string }
  | { kind: 'value' }

const has = (record: object, key: string) => Object.hasOwn(record, key)

export function mappingOf(
  placement: EditorPlacement,
  name: string,
  rows: readonly VarRow[],
): Mapping {
  if (has(placement.drafts, name)) return { kind: 'value' }
  if (has(placement.refs, name)) {
    const key = placement.refs[name]!
    return rows.some((r) => r.key === key) ? { kind: 'var', key } : { kind: 'auto' }
  }
  const given = placement.variables ?? {}
  if (!has(given, name)) return { kind: 'auto' }
  const value = given[name]
  if (!isVarRef(value)) return { kind: 'value' }
  // A variable of that name may have been added since.
  const row = rows.find((r) => r.name === value.var)
  return row ? { kind: 'var', key: row.key } : { kind: 'missing', name: value.var }
}

/** The draft of a fixed value: what was typed, else the saved value. */
export function valueDraft(
  placement: EditorPlacement,
  variable: Variable,
): Draft {
  if (has(placement.drafts, variable.name)) return placement.drafts[variable.name]!
  const given = placement.variables ?? {}
  if (has(given, variable.name) && !isVarRef(given[variable.name])) {
    return draftOf(variable, given[variable.name])
  }
  return variable.default !== undefined
    ? draftOf(variable, variable.default)
    : emptyDraft(variable)
}

const without = <T>(record: Record<string, T>, key: string) => {
  const next = { ...record }
  delete next[key]
  return next
}

/** The placement with another mapping for a chart variable. */
export function setMapping(
  placement: EditorPlacement,
  variable: Variable,
  mapping: Mapping,
): EditorPlacement {
  const name = variable.name
  const cleared = {
    ...placement,
    variables: without(placement.variables ?? {}, name),
    refs: without(placement.refs, name),
    drafts: without(placement.drafts, name),
  }
  switch (mapping.kind) {
    case 'auto':
      return cleared
    case 'var':
      return { ...cleared, refs: { ...cleared.refs, [name]: mapping.key } }
    case 'missing':
      return {
        ...cleared,
        variables: { ...cleared.variables, [name]: { var: mapping.name } },
      }
    case 'value':
      return {
        ...cleared,
        drafts: { ...cleared.drafts, [name]: valueDraft(placement, variable) },
      }
  }
}

/**
 * The placement as the server saves it, with references to dashboard
 * variables by their current names and the typed values parsed for the
 * chart's variables, or the errors of those that do not fit. A reference
 * to a removed variable is left out: the value comes as without one.
 */
export function savedPlacement(
  placement: EditorPlacement,
  chartVariables: readonly Variable[] | undefined,
  rows: readonly VarRow[],
): { placement: Placement } | { errors: Record<string, VarError> } {
  const variables: Record<string, unknown> = { ...(placement.variables ?? {}) }
  for (const [name, key] of Object.entries(placement.refs)) {
    const row = rows.find((r) => r.key === key)
    if (row) variables[name] = { var: row.name }
  }
  const errors: Record<string, VarError> = {}
  for (const [name, draft] of Object.entries(placement.drafts)) {
    const variable = chartVariables?.find((v) => v.name === name)
    // A typed value always has its variable: the editor shows the field
    // only for variables of a loaded chart.
    if (!variable) continue
    const parsed = parseDraft(variable, draft)
    if ('error' in parsed) errors[name] = parsed.error
    else variables[name] = parsed.value
  }
  if (Object.keys(errors).length > 0) return { errors }
  const out: Placement = { chart: placement.chart, layout: placement.layout }
  if (Object.keys(variables).length > 0) out.variables = variables
  return { placement: out }
}

// The maps of a placement that mean the same empty or left out.
const optionalMaps = new Set(['variables', 'refs', 'drafts'])

/**
 * JSON with sorted keys, to compare drafts. An empty `variables`, `refs`
 * or `drafts` counts as left out; other empty objects (an empty run filter
 * typed as a value) are values.
 */
export function canonical(value: unknown): string {
  const norm = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(norm)
    if (typeof v !== 'object' || v === null) return v
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(v).sort()) {
      const item = norm((v as Record<string, unknown>)[key])
      const empty =
        optionalMaps.has(key) &&
        typeof item === 'object' &&
        item !== null &&
        Object.keys(item).length === 0
      if (item !== undefined && !empty) out[key] = item
    }
    return out
  }
  return JSON.stringify(norm(value))
}

/**
 * The draft with new variable rows. References to the rows that are gone
 * are dropped, so a row added later with the same key does not inherit
 * them: those chart variables go back to their automatic value.
 */
export function withRows(draft: EditorDraft, rows: VarRow[]): EditorDraft {
  const keys = new Set(rows.map((r) => r.key))
  const placements = draft.placements.map((placement) => {
    const gone = Object.entries(placement.refs).filter(([, key]) => !keys.has(key))
    if (gone.length === 0) return placement
    const refs = { ...placement.refs }
    for (const [name] of gone) delete refs[name]
    return { ...placement, refs }
  })
  return { ...draft, variables: rows, placements }
}
