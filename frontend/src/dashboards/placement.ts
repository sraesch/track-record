// Placements of charts on a dashboard (ADR 0022, "Variables", "Storage and
// history"): which values each placed chart gets, and where it sits on the
// grid of the page (ADR 0023).
import type { components } from '../api/schema'
import {
  type Values,
  type Variable,
} from '../charts/variables/variables'
import { type ChartKey, isBuiltinName, keyOf } from '../charts/pages/chartModel'

type Schemas = components['schemas']
export type Placement = Schemas['Placement']
export type PlacedChart = Schemas['PlacedChart']
export type Layout = Schemas['Layout']
export type DashboardVariable = Schemas['DashboardVariable']

/** Columns of the dashboard grid. */
export const gridColumns = 12

/**
 * The highest the editor makes a chart, in rows (a few screens). Taller
 * ones saved through the API are kept as they are.
 */
export const maxHeight = 100

/** Size of a chart added to a dashboard, in grid cells. */
export const defaultSize = { w: 6, h: 5 } as const

/** A placement value that takes a variable of the dashboard. */
export type VarRef = { var: string }

export function isVarRef(value: unknown): value is VarRef {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    typeof (value as { var?: unknown }).var === 'string'
  )
}

/** The id of a saved chart, or undefined for a built-in one. */
export function placedId(chart: PlacedChart): number | undefined {
  return 'id' in chart ? chart.id : undefined
}

/**
 * The key of the placed chart: the id of a saved one, the name of a
 * built-in one; undefined for a name this app does not know.
 */
export function placedKey(chart: PlacedChart): ChartKey | undefined {
  if ('id' in chart) return chart.id
  return isBuiltinName(chart.builtin) ? chart.builtin : undefined
}

/** How a placement names a chart from the list. */
export function placedChart(chart: {
  id?: number | null
  builtin?: string | null
}): PlacedChart {
  const key = keyOf(chart)
  return typeof key === 'string' ? { builtin: key } : { id: key }
}

/**
 * Where each variable of a placed chart takes its value from: the
 * placement's literal, or a variable of the dashboard (the one the
 * placement names, else the one of the same name). Variables that get
 * neither are left out: the chart's default applies.
 */
export type ValueSource = { literal: unknown } | { dashboard: string }

export function valueSources(
  placement: Placement,
  chartVariables: readonly Variable[],
  dashboardVariables: readonly DashboardVariable[],
): Record<string, ValueSource> {
  const out: Record<string, ValueSource> = {}
  const given = placement.variables ?? {}
  for (const { name } of chartVariables) {
    if (Object.hasOwn(given, name)) {
      const value = given[name]
      out[name] = isVarRef(value)
        ? { dashboard: value.var }
        : { literal: value }
    } else if (dashboardVariables.some((v) => v.name === name)) {
      out[name] = { dashboard: name }
    }
  }
  return out
}

export type PlacementValues = {
  /** The values the chart runs with; the others take its defaults. */
  values: Values
  /** Dashboard variables this chart takes values from whose value does not fit. */
  invalid: string[]
  /**
   * Chart variables fed by a variable of the dashboard that has no value
   * yet (none in the URL, no default), with the name of that variable.
   */
  unset: Record<string, string>
  /**
   * Chart variables the placement takes from a variable the dashboard
   * does not have, with the name it gives.
   */
  absent: Record<string, string>
}

/**
 * The values a placed chart runs with (ADR 0022, "Variables"). A value
 * from the dashboard is the one in the URL, else the default of the
 * dashboard variable; without either the chart's default applies.
 */
export function placementValues(
  placement: Placement,
  chartVariables: readonly Variable[],
  dashboardVariables: readonly DashboardVariable[],
  dashboardValues: Values,
  invalidDashboardValues: readonly string[] = [],
): PlacementValues {
  const values: Values = {}
  const invalid: string[] = []
  const unset: Record<string, string> = {}
  const absent: Record<string, string> = {}
  const sources = valueSources(placement, chartVariables, dashboardVariables)
  for (const [name, source] of Object.entries(sources)) {
    if ('literal' in source) {
      values[name] = source.literal
      continue
    }
    const from = source.dashboard
    if (invalidDashboardValues.includes(from)) {
      if (!invalid.includes(from)) invalid.push(from)
    }
    else if (Object.hasOwn(dashboardValues, from)) {
      values[name] = dashboardValues[from]
    }
    else {
      const declared = dashboardVariables.find((v) => v.name === from)
      if (declared?.default !== undefined) values[name] = declared.default
      else if (declared) unset[name] = from
      else absent[name] = from
    }
  }
  return { values, invalid, unset, absent }
}

/** Placements in reading order: by row, then by column. */
export function readingOrder<T extends { layout: Layout }>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x,
  )
}

/**
 * The layouts compacted upwards (ADR 0023): each chart, in reading order
 * (ties keep their order), moved up as far as it goes without overlapping
 * the charts before it, or below the one it overlaps. Like
 * react-grid-layout's vertical compaction, which leaves the result as it
 * is, so the grid draws what the editor saves. For layouts that overlap
 * (only possible through the API), the two can order charts differently.
 */
export function compactLayouts<T extends { layout: Layout }>(
  items: readonly T[],
): T[] {
  return compactAround(items, undefined)
}

/**
 * The layouts compacted as `compactLayouts` does, with the item at
 * `pinned` (if any) held where it is, as react-grid-layout holds the chart
 * being dragged.
 */
function compactAround<T extends { layout: Layout }>(
  items: readonly T[],
  pinned: number | undefined,
): T[] {
  const held = pinned === undefined ? undefined : items[pinned]
  const placed: Layout[] = held ? [held.layout] : []
  const moved = new Map<T, Layout>()
  for (const item of readingOrder(items)) {
    if (item === held) continue
    const layout = clampLayout(item.layout)
    let y = layout.y
    while (y > 0 && !placed.some((p) => overlaps(p, { ...layout, y: y - 1 }))) {
      y--
    }
    for (;;) {
      const blocker = placed.find((p) => overlaps(p, { ...layout, y }))
      if (!blocker) break
      y = blocker.y + blocker.h
    }
    const next = { ...layout, y }
    placed.push(next)
    moved.set(item, next)
  }
  return items.map((item) => {
    const layout = moved.get(item)
    if (!layout) return item
    const same =
      layout.x === item.layout.x &&
      layout.y === item.layout.y &&
      layout.w === item.layout.w &&
      layout.h === item.layout.h
    return same ? item : { ...item, layout }
  })
}

/**
 * The items with one of them moved to `layout`, as a drag puts it there:
 * the charts it now overlaps move down below it, and those they then
 * overlap below them. Compacting afterwards keeps the moved chart where it
 * went, also above a chart that was there before. A chart moved down
 * swaps with the one it lands on, as react-grid-layout does: that one goes
 * up above it if there is room. `moved` is the chart where it was before.
 */
export function moveTo<T extends { layout: Layout }>(
  items: readonly T[],
  moved: T,
  layout: Layout,
): T[] {
  const others = readingOrder(items.filter((i) => i !== moved))
  const down = layout.y > moved.layout.y
  const placed: Layout[] = [layout]
  const next = new Map<T, Layout>([[moved, layout]])
  for (const item of others) {
    let y = item.layout.y
    if (down && overlaps(layout, item.layout)) {
      const above = { ...item.layout, y: Math.max(layout.y - item.layout.h, 0) }
      const free =
        !placed.some((p) => overlaps(p, above)) &&
        !others.some((o) => o !== item && !next.has(o) && overlaps(o.layout, above))
      if (free) y = above.y
    }
    for (;;) {
      const blocker = placed.find((p) => overlaps(p, { ...item.layout, y }))
      if (!blocker) break
      y = blocker.y + blocker.h
    }
    const out = { ...item.layout, y }
    placed.push(out)
    next.set(item, out)
  }
  return items.map((item) => {
    const layout = next.get(item)!
    return layout.y === item.layout.y && item !== moved
      ? item
      : { ...item, layout }
  })
}

/**
 * The items with one of them put at `layout` through the fields of the
 * editor (ADR 0023). Down, it moves a row at a time, as a drag passes
 * the rows: each chart it passes goes up above it. A chart that would
 * float back to where it was (a taller one is below it) goes on until it
 * is below that one. Up, it goes there at once and the charts in the way
 * move down. `moved` is the chart where it was before. The moved chart is
 * not compacted.
 */
export function moveToRow<T extends { layout: Layout }>(
  items: readonly T[],
  moved: T,
  layout: Layout,
): T[] {
  const index = items.indexOf(moved)
  const from = moved.layout
  if (layout.y <= from.y) return moveTo(items, moved, layout)
  let current: readonly T[] = items
  // Column and size first, in the row it is in.
  const resized = { ...layout, y: from.y }
  if (
    resized.x !== from.x ||
    resized.w !== from.w ||
    resized.h !== from.h
  ) {
    current = moveTo(current, moved, resized)
  }
  // The bottom of the others: past it every row gives the same result, so
  // a huge row does not take long.
  const bottomOf = (list: readonly T[]) =>
    list.reduce(
      (max, item, i) =>
        i === index ? max : Math.max(max, item.layout.y + item.layout.h),
      0,
    )
  const compactedY = (list: readonly T[]) => compactLayouts(list)[index]!.layout.y
  for (let y = from.y + 1; ; y++) {
    // As while dragging, the others are compacted around it at each row,
    // so that the charts it pushes do not drift down ahead of it.
    current = compactAround(
      moveTo(current, current[index]!, { ...layout, y }),
      index,
    )
    const bottom = bottomOf(current)
    if (
      y >= Math.min(layout.y, bottom) &&
      (compactedY(current) > from.y || y >= bottom)
    ) {
      break
    }
  }
  return [...current]
}

function overlaps(a: Layout, b: Layout): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  )
}

/**
 * Where a chart of the given size fits: the first free place, row by row,
 * left to right, below the charts if nothing above is free.
 */
export function nextFreeSlot(
  taken: readonly Layout[],
  w: number = defaultSize.w,
  h: number = defaultSize.h,
): Layout {
  const width = Math.min(Math.max(w, 1), gridColumns)
  const bottom = taken.reduce((max, l) => Math.max(max, l.y + l.h), 0)
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + width <= gridColumns; x++) {
      const slot = { x, y, w: width, h }
      if (!taken.some((l) => overlaps(l, slot))) return slot
    }
  }
  return { x: 0, y: bottom, w: width, h }
}

/** A layout kept within the grid: whole cells, at least one, 12 columns. */
export function clampLayout(layout: Layout): Layout {
  const whole = (n: number, min: number) =>
    Number.isFinite(n) ? Math.max(min, Math.round(n)) : min
  const w = Math.min(whole(layout.w, 1), gridColumns)
  return {
    x: Math.min(whole(layout.x, 0), gridColumns - w),
    y: whole(layout.y, 0),
    w,
    h: whole(layout.h, 1),
  }
}

/** The key of the n-th placement on the grid. */
export const placementKey = (index: number) => `p${index}`

/** The ids of the saved charts that placements name, each once, in order. */
export function placedIds(placements: readonly Placement[]): number[] {
  const ids = placements.flatMap((p) => {
    const id = placedId(p.chart)
    return id === undefined ? [] : [id]
  })
  return [...new Set(ids)]
}

/** The charts, saved or built-in, that placements name, each once, in order. */
export function placedKeys(placements: readonly Placement[]): ChartKey[] {
  const keys = placements.flatMap((p) => {
    const key = placedKey(p.chart)
    return key === undefined ? [] : [key]
  })
  return [...new Set(keys)]
}
