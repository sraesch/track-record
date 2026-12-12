// Values of the variables of a chart or dashboard (docs/rest/chart-spec.md,
// "Variables", FR-21, FR-25): how they are typed into a form and how they live
// in the URL, so that a link shows the same view again.
//
// In the URL a value is `v.<name>=…` (names have no dots):
// - text, number, boolean, time, metric and attribute: the value as text;
//   a time in RFC 3339;
// - a list: the parameter once per item; an empty list is one empty
//   parameter (`v.<name>=`);
// - a run filter: one parameter per field, `v.<name>.<field>=…`, a list
//   field once per item; an empty filter is `v.<name>=`;
// - a list of run filters: each filter as JSON.
// A variable without a parameter takes its default, so a value equal to
// the default is left out of the URL.
import type { components } from '../../api/schema'
import { derivedReference, quoteName } from '../../dsl/syntax'
import { runFilterField } from './runFilterFields'

export type VariableType = components['schemas']['VariableType']

/** A variable as a spec or a dashboard declares it. */
export type Variable = {
  name: string
  type: VariableType
  list?: boolean
  default?: unknown
  /** A run may leave it without a value; it has no default. */
  optional?: boolean
}

/** Values of variables by name, as a run takes them. */
/** The types of variables, in the order of `VarType` on the server. */
export const variableTypes: readonly VariableType[] = [
  'text',
  'number',
  'boolean',
  'time',
  'metric',
  'run_filter',
  'attribute',
]

/**
 * Letters, digits, `_` and `-`: names that go into the URL as `v.<name>`
 * (`variables::valid_name` on the server).
 */
export const isVariableName = (name: string) => /^[A-Za-z0-9_-]+$/.test(name)

/**
 * A setting given by a variable (docs/rest/chart-spec.md, "Variables"):
 * `{"var": name}`.
 */
export type Var = { var: string }

/** Whether `value` stands for a variable: an object with just `var`. */
export function isVar(value: unknown): value is Var {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    typeof (value as { var?: unknown }).var === 'string'
  )
}

export type Values = Record<string, unknown>

/**
 * A value as a form edits it: text for a single value (so that a number
 * can be half typed), texts for a list, texts per field for a run filter.
 */
export type Draft = string | string[] | Record<string, string | string[]>

/** Why a draft is not a value; the form says it in words. */
export type VarError =
  | { kind: 'number' | 'boolean' | 'empty' | 'json'; value?: string }
  /** A time; `field` names the run filter field it is in. */
  | { kind: 'time'; value?: string; field?: string }
  | { kind: 'field' | 'integer' | 'option' | 'uuid' | 'param'; field: string; value?: string }

export type Parsed = { value: unknown } | { error: VarError }

export const prefix = 'v.'

/** The variables a chart spec declares; what is not one is left out. */
export function variablesOf(spec: { variables?: unknown }): Variable[] {
  if (!Array.isArray(spec.variables)) return []
  return (spec.variables as unknown[])
    .filter(
      (v): v is Variable =>
        typeof v === 'object' &&
        v !== null &&
        typeof (v as Variable).name === 'string' &&
        typeof (v as Variable).type === 'string',
    )
    .map((v) => {
      // `"default": null` is no default, as the server reads it.
      if (v.default !== null) return v
      const { default: _, ...rest } = v
      return rest
    })
}

// A JSON number: no hex, no spaces, no Infinity.
const jsonNumber = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/

// RFC 3339 with seconds, as the server parses it.
const rfc3339 =
  /^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Turns a time into RFC 3339 without milliseconds that are zero. */
export function toRfc3339(date: Date): string {
  return date.toISOString().replace('.000Z', 'Z')
}

function parseScalar(type: VariableType, text: string): Parsed {
  switch (type) {
    case 'number': {
      const n = Number(text)
      return !jsonNumber.test(text) || !Number.isFinite(n)
        ? { error: { kind: 'number', value: text } }
        : { value: n }
    }
    case 'boolean':
      return text === 'true' || text === 'false'
        ? { value: text === 'true' }
        : { error: { kind: 'boolean', value: text } }
    case 'time':
      return rfc3339.test(text.trim())
        ? { value: text.trim() }
        : { error: { kind: 'time', value: text } }
    case 'metric':
    case 'attribute':
      return text.trim() === ''
        ? { error: { kind: 'empty' } }
        : { value: text.trim() }
    case 'text':
      return { value: text }
    case 'run_filter':
      return parseFilterJson(text)
  }
}

function parseFilterJson(text: string): Parsed {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { error: { kind: 'json', value: text } }
  }
  if (!isObject(value)) return { error: { kind: 'json', value: text } }
  return parseFilter(filterDraft(value))
}

/** The fields of a run filter as a form edits them. */
export function filterDraft(
  filter: Record<string, unknown>,
): Record<string, string | string[]> {
  const draft: Record<string, string | string[]> = {}
  for (const [name, value] of Object.entries(filter)) {
    draft[name] = Array.isArray(value)
      ? value.map((item) => String(item))
      : String(value)
  }
  return draft
}

function parseFilter(draft: Record<string, string | string[]>): Parsed {
  const filter: Record<string, unknown> = {}
  for (const [name, raw] of Object.entries(draft)) {
    const parsed = parseFilterField(name, raw)
    if ('error' in parsed) return parsed
    if (parsed.value !== undefined) filter[name] = parsed.value
  }
  return { value: filter }
}

/**
 * The value of one field of a run filter as typed, or why it is none. An
 * empty field filters nothing: its value is undefined, and it is left out.
 */
export function parseFilterField(name: string, raw: string | string[]): Parsed {
  const field = runFilterField(name)
  if (!field) return { error: { kind: 'field', field: name } }
  // Texts keep their spaces (the server compares them as they are);
  // numbers and times are read without them.
  const items = (Array.isArray(raw) ? raw : [raw]).filter(
    (item) => item.trim() !== '',
  )
  if (items.length === 0) return { value: undefined }
  const values: unknown[] = []
  for (const item of items) {
    if (field.type === 'number') {
      const n = Number(item.trim())
      if (
        !/^-?\d+$/.test(item.trim()) ||
        !Number.isSafeInteger(n) ||
        n < (field.min ?? -Infinity)
      ) {
        return { error: { kind: 'integer', field: name, value: item } }
      }
      values.push(n)
    } else if (field.type === 'time') {
      if (!rfc3339.test(item.trim())) {
        return { error: { kind: 'time', field: name, value: item } }
      }
      values.push(item.trim())
    } else {
      if (field.options && !field.options.includes(item)) {
        return { error: { kind: 'option', field: name, value: item } }
      }
      if (name === 'run_id' && !uuid.test(item)) {
        return { error: { kind: 'uuid', field: name, value: item } }
      }
      if (name === 'param' && !/^[^=]*\S[^=]*=/.test(item)) {
        return { error: { kind: 'param', field: name, value: item } }
      }
      values.push(item)
    }
  }
  return { value: field.list ? values : values[0] }
}

/** The value of a draft, or why it is none. */
export function parseDraft(variable: Variable, draft: Draft): Parsed {
  if (variable.list) {
    const all = Array.isArray(draft) ? draft : [String(draft)]
    // Run filters are typed one per line; blank lines are not filters.
    const items =
      variable.type === 'run_filter'
        ? all.filter((item) => item.trim() !== '')
        : all
    const values: unknown[] = []
    for (const item of items) {
      const parsed = parseScalar(variable.type, item)
      if ('error' in parsed) return parsed
      values.push(parsed.value)
    }
    return { value: values }
  }
  if (variable.type === 'run_filter') {
    return isObject(draft)
      ? parseFilter(draft as Record<string, string | string[]>)
      : { error: { kind: 'json', value: String(draft) } }
  }
  return parseScalar(variable.type, Array.isArray(draft) ? '' : String(draft))
}

/**
 * The suggestions of a `metric` value: expressions, so names that are not
 * plain DSL names are quoted (`` `frame-time` ``, `` derived.`load time` ``).
 */
export function metricSuggestions(metrics: string[], derived: string[]): string[] {
  return [...metrics.map(quoteName), ...derived.map(derivedReference)]
}

/** A value as a form edits it. */
export function draftOf(variable: Variable, value: unknown): Draft {
  const one = (item: unknown): string =>
    variable.type === 'run_filter'
      ? JSON.stringify(item)
      : item === undefined || item === null
        ? ''
        : String(item)
  if (variable.list) return Array.isArray(value) ? value.map(one) : []
  if (variable.type === 'run_filter') {
    return isObject(value) ? filterDraft(value) : {}
  }
  return one(value)
}

/**
 * True for a draft nothing was entered into. A yes-or-no is never empty:
 * unticked is a value; neither is a run filter without conditions.
 */
export function isEmptyDraft(variable: Variable, draft: Draft): boolean {
  if (variable.type === 'boolean' && !variable.list) return false
  // An empty run filter takes every run: a value of its own.
  if (variable.type === 'run_filter' && !variable.list) return false
  if (Array.isArray(draft)) return draft.every((item) => item.trim() === '')
  if (typeof draft === 'string') return draft.trim() === ''
  return Object.values(draft).every((value) =>
    Array.isArray(value) ? value.length === 0 : value.trim() === '',
  )
}

/** The empty draft of a variable without a value or default. */
export function emptyDraft(variable: Variable): Draft {
  if (variable.list) return []
  if (variable.type === 'run_filter') return {}
  if (variable.type === 'boolean') return 'false'
  return ''
}

/** Equal JSON values; the order of object keys does not count. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, i) => sameValue(item, b[i]))
    )
  }
  if (isObject(a) || isObject(b)) {
    if (!isObject(a) || !isObject(b)) return false
    const keys = Object.keys(a)
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => key in b && sameValue(a[key], b[key]))
    )
  }
  return a === b
}

/** The URL parameters of one value, `v.` and the name included. */
export function valueEntries(
  variable: Variable,
  value: unknown,
): [string, string][] {
  const key = prefix + variable.name
  const draft = draftOf(variable, value)
  if (Array.isArray(draft)) {
    return draft.length === 0 ? [[key, '']] : draft.map((item) => [key, item])
  }
  if (typeof draft === 'string') return [[key, draft]]
  const entries: [string, string][] = []
  for (const [field, raw] of Object.entries(draft)) {
    for (const item of Array.isArray(raw) ? raw : [raw]) {
      entries.push([`${key}.${field}`, item])
    }
  }
  return entries.length === 0 ? [[key, '']] : entries
}

/** The draft a variable has in the URL, or undefined if it has none. */
export function urlDraft(
  variable: Variable,
  params: URLSearchParams,
): Draft | undefined {
  const key = prefix + variable.name
  const own = params.getAll(key)
  if (variable.type === 'run_filter' && !variable.list) {
    const fields: Record<string, string | string[]> = {}
    let found = own.length > 0
    for (const [name, value] of params) {
      if (!name.startsWith(`${key}.`)) continue
      found = true
      const field = name.slice(key.length + 1)
      const info = runFilterField(field)
      const before = fields[field]
      if (info?.list) {
        fields[field] = [...(Array.isArray(before) ? before : []), value]
      } else {
        fields[field] = value
      }
    }
    // `v.<name>=` alone is the empty filter; text in it is not a filter.
    if (own.some((value) => value !== '')) return own[0]
    return found ? fields : undefined
  }
  if (own.length === 0) return undefined
  if (variable.list) {
    return own.length === 1 && own[0] === '' ? [] : own
  }
  return own[0]
}

export type UrlValues = {
  /** The values the URL gives, by name; others take their default. */
  values: Values
  /** Values in the URL that do not fit their variable. */
  invalid: Record<string, VarError>
}

/** Reads the values of the variables from a URL query. */
export function parseValues(
  variables: readonly Variable[],
  params: URLSearchParams,
): UrlValues {
  const values: Values = {}
  const invalid: Record<string, VarError> = {}
  for (const variable of variables) {
    const draft = urlDraft(variable, params)
    if (draft === undefined) continue
    const parsed = parseDraft(variable, draft)
    if ('error' in parsed) invalid[variable.name] = parsed.error
    else values[variable.name] = parsed.value
  }
  return { values, invalid }
}

/**
 * The URL query with the given values in place of the old ones. Other
 * parameters stay; a value equal to the default is left out.
 */
export function withValues(
  params: URLSearchParams,
  variables: readonly Variable[],
  values: Values,
): URLSearchParams {
  const next = new URLSearchParams()
  for (const [key, value] of params) {
    if (!key.startsWith(prefix)) next.append(key, value)
  }
  for (const variable of variables) {
    if (!Object.hasOwn(values, variable.name)) continue
    const value = values[variable.name]
    if (variable.default !== undefined && sameValue(value, variable.default)) {
      continue
    }
    for (const [key, item] of valueEntries(variable, value)) {
      next.append(key, item)
    }
  }
  return next
}

/** The query of a URL that carries values, e.g. to link to a chart. */
export function valuesQuery(variables: readonly Variable[], values: Values) {
  const query = withValues(new URLSearchParams(), variables, values).toString()
  return query === '' ? '' : `?${query}`
}

/**
 * The variables that have neither a value nor a default and are not
 * optional: a run needs them.
 */
export function missingValues(
  variables: readonly Variable[],
  values: Values,
): string[] {
  return variables
    .filter(
      (v) =>
        !Object.hasOwn(values, v.name) && v.default === undefined && !v.optional,
    )
    .map((v) => v.name)
}
