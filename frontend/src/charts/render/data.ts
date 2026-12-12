// Reading the result of a chart run (docs/rest/chart-spec.md, "Frames, points
// and groups", "Attributes"): the values a role names, per point, and what kind
// of axis they make.
import type { components } from '../../api/schema'

export type ChartTree = components['schemas']['ChartTree']
export type ChartGroup = components['schemas']['ChartGroup']
export type ChartFrame = components['schemas']['ChartFrame']
export type ChartPoint = components['schemas']['ChartPoint']
export type KeyValue = components['schemas']['KeyValue']
export type AttrJson = components['schemas']['AttrJson']

/** The type of an attribute's values; `any` keeps the JSON type (params). */
export type AttrType = 'number' | 'time' | 'text' | 'bool' | 'list' | 'any'

// In step with FIXED and PREFIXED in track-record-core::chart::attributes.
const fixed: Readonly<Record<string, AttrType>> = {
  'run.id': 'text',
  'run.started_at': 'time',
  'run.ended_at': 'time',
  'run.status': 'text',
  'run.trigger': 'text',
  'run.valid': 'bool',
  'run.tags': 'list',
  'suite.name': 'text',
  'suite.version': 'number',
  'sut.id': 'number',
  'sut.commit': 'text',
  'sut.branch': 'text',
  'sut.build_config': 'text',
  'sut.tag': 'text',
  'environment.id': 'number',
  'scenario.name': 'text',
  'scenario.version': 'number',
  'device.name': 'text',
  'device.details': 'number',
  'case_execution.id': 'text',
  'test_case.id': 'number',
  'sample.id': 'text',
  'sample.repetition': 'number',
  'sample.warmup': 'bool',
  source: 'text',
  metric: 'text',
}

const prefixed: readonly (readonly [string, AttrType])[] = [
  ['asset.', 'text'],
  ['param.', 'any'],
  ['attr.', 'number'],
]

function ownType(name: string): AttrType | undefined {
  if (name in fixed) return fixed[name]
  return prefixed.find(([prefix]) => name.startsWith(prefix))?.[1]
}

/**
 * The type of attribute `name`, also of a matched partner's
 * (`b.run.started_at` after a combine); undefined for an unknown name.
 */
export function attributeType(name: string): AttrType | undefined {
  const own = ownType(name)
  if (own) return own
  const dot = name.indexOf('.')
  return dot > 0 ? attributeType(name.slice(dot + 1)) : undefined
}

/** A value of a role at a point: a number, a text (times: RFC 3339) or
 * another JSON value; null for no value or a missing attribute. */
export type RoleValue = number | string | boolean | unknown[] | null

/** Where the values of a role come from in a frame. */
export type RoleSource =
  | { kind: 'column'; index: number; unit: string }
  | { kind: 'attribute'; name: string }

/** A role names a column of the frame, or else an attribute. */
export function roleSource(frame: ChartFrame, name: string): RoleSource {
  const index = frame.columns.findIndex((c) => c.name === name)
  if (index >= 0) {
    return { kind: 'column', index, unit: frame.columns[index]!.unit }
  }
  return { kind: 'attribute', name }
}

/** Attribute `name` of point `i`: the point's own value, else the frame's. */
export function pointAttribute(
  frame: ChartFrame,
  i: number,
  name: string,
): AttrJson | undefined {
  return frame.points[i]?.attributes?.[name] ?? frame.attributes[name]
}

function asRoleValue(value: unknown): RoleValue {
  if (
    typeof value === 'number' ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    Array.isArray(value)
  ) {
    return value
  }
  return null
}

/** The value of role `name` at point `i`, with its unit. */
export function roleValue(
  frame: ChartFrame,
  i: number,
  name: string,
): { value: RoleValue; unit: string } {
  const source = roleSource(frame, name)
  if (source.kind === 'column') {
    return {
      value: frame.points[i]?.values[source.index] ?? null,
      unit: source.unit,
    }
  }
  const attr = pointAttribute(frame, i, name)
  return { value: asRoleValue(attr?.value), unit: attr?.unit ?? '' }
}

/** The number of a column at a point; null for no value. */
export function columnValue(
  frame: ChartFrame,
  i: number,
  name: string,
): number | null {
  const index = frame.columns.findIndex((c) => c.name === name)
  return index < 0 ? null : (frame.points[i]?.values[index] ?? null)
}

export type AxisKind = 'value' | 'time' | 'category'

/**
 * The kind of axis role `name` makes over `frames`: a column is a number;
 * an attribute is a time, a number or a category by its type, a
 * parameter by its values (all numbers make a number axis).
 */
export function axisKind(
  frames: readonly ChartFrame[],
  name: string,
): AxisKind {
  if (frames.some((f) => roleSource(f, name).kind === 'column')) return 'value'
  const type = attributeType(name)
  if (type === 'time') return 'time'
  if (type === 'number') return 'value'
  if (type === 'any') {
    let seen = false
    for (const frame of frames) {
      for (let i = 0; i < Math.max(frame.points.length, 1); i++) {
        const { value } = roleValue(frame, i, name)
        if (value === null) continue
        if (typeof value !== 'number') return 'category'
        seen = true
      }
    }
    return seen ? 'value' : 'category'
  }
  return 'category'
}

/** A time attribute as milliseconds since the epoch; null if not a time. */
export function timeValue(value: RoleValue): number | null {
  if (typeof value !== 'string') return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

/**
 * The value of a role on an axis of `kind`: a number, or a category key
 * (of the value in `unit`).
 */
export function axisValue(
  kind: AxisKind,
  value: RoleValue,
  unit = '',
): number | string | null {
  if (value === null) return null
  switch (kind) {
    case 'time':
      return timeValue(value)
    case 'value':
      return typeof value === 'number' && Number.isFinite(value) ? value : null
    case 'category':
      return categoryKey(value, unit)
  }
}

/**
 * A stable key of a category value with its unit: `10` and `"10"` stay
 * apart, and so do `10 MB` and `10 kB`, which the server does not convert
 * on an axis of categories without a unit of its own.
 */
export function categoryKey(value: RoleValue, unit: string): string {
  return JSON.stringify(unit ? [value, unit] : [value])
}

/**
 * The distinct units of role `name` in the frames, in order; '' stands for
 * values without a unit, so that a role with and without one has several.
 */
export function roleUnits(frames: readonly ChartFrame[], name: string): string[] {
  const units = new Set<string>()
  for (const frame of frames) {
    const source = roleSource(frame, name)
    if (source.kind === 'column') {
      units.add(source.unit)
      continue
    }
    for (let i = 0; i < Math.max(frame.points.length, 1); i++) {
      const unit = pointAttribute(frame, i, name)?.unit
      if (unit !== undefined) units.add(unit)
    }
  }
  return [...units]
}

/** All frames of a tree, in order. */
export function framesOf(tree: ChartTree): ChartFrame[] {
  if (tree.frames) return tree.frames
  return (tree.groups ?? []).flatMap((g) => framesOf(g.tree))
}

/** Number of group levels above the frames. */
export function depthOf(tree: ChartTree): number {
  if (!tree.groups) return 0
  const first = tree.groups[0]
  return 1 + (first ? depthOf(first.tree) : 0)
}

/** The attribute that all frames share with the same value, if any. */
export function sharedAttribute(
  frames: readonly ChartFrame[],
  name: string,
): unknown {
  const first = frames[0]?.attributes[name]
  if (!first) return undefined
  const same = frames.every(
    (f) =>
      f.attributes[name] !== undefined &&
      JSON.stringify(f.attributes[name]) === JSON.stringify(first),
  )
  return same ? first.value : undefined
}
