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
 * removed. `drafts` holds the fixed values typed for chart variables; they
 * become values in `variables` when the dashboard is saved.
 */
export type EditorPlacement = Placement & {
  uid: number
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
    placements: dashboard.placements.map((p, uid) => ({
      ...p,
      uid,
      drafts: {},
    })),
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
  | { kind: 'var'; name: string }
  | { kind: 'value' }

export function mappingOf(placement: EditorPlacement, name: string): Mapping {
  if (name in placement.drafts) return { kind: 'value' }
  const given = placement.variables ?? {}
  if (!(name in given)) return { kind: 'auto' }
  const value = given[name]
  return isVarRef(value) ? { kind: 'var', name: value.var } : { kind: 'value' }
}

/** The draft of a fixed value: what was typed, else the saved value. */
export function valueDraft(
  placement: EditorPlacement,
  variable: Variable,
): Draft {
  const typed = placement.drafts[variable.name]
  if (typed !== undefined) return typed
  const given = placement.variables ?? {}
  if (variable.name in given && !isVarRef(given[variable.name])) {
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
  const variables = without(placement.variables ?? {}, name)
  const drafts = without(placement.drafts, name)
  switch (mapping.kind) {
    case 'auto':
      return { ...placement, variables, drafts }
    case 'var':
      return {
        ...placement,
        variables: { ...variables, [name]: { var: mapping.name } },
        drafts,
      }
    case 'value':
      return {
        ...placement,
        variables,
        drafts: { ...drafts, [name]: valueDraft(placement, variable) },
      }
  }
}

/**
 * The placement as the server saves it, with the typed values parsed for
 * the chart's variables, or the errors of those that do not fit.
 */
export function savedPlacement(
  placement: EditorPlacement,
  chartVariables: readonly Variable[] | undefined,
): { placement: Placement } | { errors: Record<string, VarError> } {
  const variables = { ...(placement.variables ?? {}) }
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

/**
 * The draft with new variable rows. Placements that take a renamed
 * variable follow the new name; those that took a removed one go back to
 * the automatic value.
 */
export function followRenames(
  draft: EditorDraft,
  rows: VarRow[],
): EditorDraft {
  const renamed = new Map<string, string | undefined>()
  for (const before of draft.variables) {
    const after = rows.find((r) => r.key === before.key)
    if (after?.name !== before.name) renamed.set(before.name, after?.name)
  }
  if (renamed.size === 0) return { ...draft, variables: rows }
  const placements = draft.placements.map((placement) => {
    let changed = false
    const variables: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(placement.variables ?? {})) {
      if (isVarRef(value) && renamed.has(value.var)) {
        changed = true
        const to = renamed.get(value.var)
        if (to !== undefined) variables[name] = { var: to }
      } else {
        variables[name] = value
      }
    }
    return changed ? { ...placement, variables } : placement
  })
  return { ...draft, variables: rows, placements }
}
