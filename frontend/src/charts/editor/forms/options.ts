// What the forms of the editor offer, from the shapes that validation
// infers for each node (POST /charts/validate, docs/rest/chart-spec.md "Format
// 1 → Validation"). Pure, so it is unit-tested.
import { accepts, type VarExpect } from '../model/catalogue'
import type { NodeShape, SpecNode, Variable } from '../model/types'

/** The families a key can name for all their attributes. */
export const keyFamilies = ['run', 'case', 'device', 'sample', 'source'] as const

/**
 * The attributes of a shape. `param.*` and `asset.*` stand for every
 * parameter and asset: they are offered as their prefix, to be completed.
 */
export function attributeOptions(shape: NodeShape | undefined): string[] {
  return (shape?.attributes ?? []).map((a) => (a.endsWith('.*') ? a.slice(0, -1) : a))
}

/** The columns of a shape (`x`, `y`, `mean`, …). */
export function columnOptions(shape: NodeShape | undefined): string[] {
  return (shape?.columns ?? []).map((c) => c.name)
}

/** The inputs of the match that the innermost level of a shape comes from. */
export function matchInputs(
  shape: NodeShape | undefined,
): { name: string; columns: string[]; attributes: string[] }[] {
  const level = shape?.levels.at(-1)
  if (level?.kind !== 'match') return []
  return level.inputs.map((input) => ({
    name: input.name,
    columns: input.columns.map((c) => c.name),
    attributes: input.attributes,
  }))
}

/** What a role offers: columns, attributes or both. */
export function roleOptions(
  shape: NodeShape | undefined,
  accept: 'column' | 'attribute' | 'any',
): string[] {
  // A name can be a column and an attribute (`x`, after a combine `b.mean`).
  return unique([
    ...(accept !== 'attribute' ? columnOptions(shape) : []),
    ...(accept !== 'column' ? attributeOptions(shape) : []),
  ])
}

/** What a key offers: families, then attributes; for tables also columns. */
export function keyOptions(shape: NodeShape | undefined, columns = false): string[] {
  return unique([
    ...(columns ? columnOptions(shape) : []),
    ...keyFamilies,
    ...attributeOptions(shape),
  ])
}

const unique = (items: string[]) => [...new Set(items)]

/** The variables that can stand for a setting. */
export function variablesFor(
  variables: readonly Variable[],
  expect: VarExpect,
): Variable[] {
  return variables.filter((v) => accepts(expect, v.type, v.list === true))
}

/**
 * A value typed into a condition: JSON where it is one (`10`, `true`,
 * `["a", "b"]`), else the text itself. Values keep their JSON type
 * (docs/rest/chart-spec.md, "filter"): `10` is not `"10"`.
 */
export function parseLiteral(text: string): unknown {
  const trimmed = text.trim()
  if (trimmed === '') return ''
  try {
    const value: unknown = JSON.parse(trimmed)
    if (value === null || typeof value === 'object' && !Array.isArray(value)) return text
    return value
  } catch {
    return text
  }
}

/** A condition's value as text, so that `parseLiteral` reads it back. */
export function formatLiteral(value: unknown): string {
  if (value === undefined) return ''
  if (typeof value === 'string') {
    // A text that reads as JSON (`10`, `true`) is written as JSON text.
    return parseLiteral(value) === value ? value : JSON.stringify(value)
  }
  return JSON.stringify(value)
}

/** A function of reduce or combine: a name, or an object with a parameter. */
export type FunctionSetting = string | { function: string; p?: number }

/** The column a function adds (`mean`, `p95`). */
export function functionColumn(f: FunctionSetting): string {
  if (typeof f === 'string') return f
  return f.function === 'percentile' ? `p${f.p ?? ''}` : f.function
}

/** What the group levels of a visualization become, outermost first. */
export const levelChoices = ['panel,color', 'color,panel', 'panel', 'color', 'none'] as const
export type LevelChoice = (typeof levelChoices)[number]

/** What the fields of a node offer comes from its input; a match keys by input a. */
export function inputShape(
  node: SpecNode,
  shapes: Readonly<Record<string, NodeShape>>,
): NodeShape | undefined {
  return typeof node.input === 'string'
    ? shapes[node.input]
    : typeof node.inputs?.a === 'string'
      ? shapes[node.inputs.a]
      : undefined
}
