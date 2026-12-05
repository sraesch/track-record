// The preview of a node as a tree (FR-23, ADR 0027): the parts of the
// node's output that are loaded, and the flat list of rows the tree shows
// from them. Rows whose part is not loaded yet stand in for it, so the
// list has its full length and the virtual scroller knows what to load.
// Pure, so that it is tested without React.
import type { components } from '../../../api/schema'
import type { ChartPart } from '../../run/stream'

type Schemas = components['schemas']
export type ChartLevel = Schemas['ChartLevel']
export type ChartPoints = Schemas['ChartPoints']
export type LevelGroup = Schemas['LevelGroup']
export type LevelFrame = Schemas['LevelFrame']
export type ChartPoint = Schemas['ChartPoint']
export type ChartColumn = Schemas['ChartColumn']
export type AttrJson = Schemas['AttrJson']
export type NamedAttribute = { name: string; attribute: AttrJson }

/** Children or points asked for at a time. */
export const pageSize = 100

/** A part to load: a page of the level at `path`, or of a frame's points. */
export type PartRequest = { path: number[]; frame?: number; page: number }

export function partKey(part: PartRequest): string {
  const where = part.path.join('/')
  return part.frame === undefined ? `L:${where}:${part.page}` : `P:${where}:${part.frame}:${part.page}`
}

type Pages<T> = { total: number; pages: Map<number, T> }
type LevelPages = Pages<ChartLevel> & { frameCount: number; shared: NamedAttribute[] }

/** What is loaded of a node's output, by level and by frame. */
export type Store = {
  levels: Map<string, LevelPages>
  points: Map<string, Pages<ChartPoints>>
}

export const emptyStore = (): Store => ({ levels: new Map(), points: new Map() })

const levelKey = (path: readonly number[]) => path.join('/')
const frameKey = (path: readonly number[], frame: number) => `${levelKey(path)}:${frame}`

function named(attributes: Record<string, AttrJson>): NamedAttribute[] {
  return Object.keys(attributes)
    .sort()
    .map((name) => ({ name, attribute: attributes[name]! }))
}

/** `store` with the part that answered `request`, nested levels included. */
export function addPart(store: Store, request: PartRequest, part: ChartPart): Store {
  const next: Store = { levels: new Map(store.levels), points: new Map(store.points) }
  if (part.kind === 'points') {
    const key = frameKey(request.path, request.frame ?? 0)
    const pages = new Map(next.points.get(key)?.pages)
    pages.set(request.page, part.points)
    next.points.set(key, { total: part.points.total, pages })
    return next
  }
  const add = (path: number[], level: ChartLevel) => {
    const key = levelKey(path)
    const pages = new Map(next.levels.get(key)?.pages)
    pages.set(Math.floor(level.offset / pageSize), level)
    next.levels.set(key, {
      total: level.total,
      frameCount: level.frame_count,
      shared: named(level.shared),
      pages,
    })
    level.groups?.forEach((group, i) => {
      if (group.level) add([...path, level.offset + i], group.level)
    })
  }
  add(request.path, part.level)
  return next
}

type Base = {
  id: string
  depth: number
  parent: string | undefined
  expandable: boolean
  /** Its place among its siblings, from 1, and their number (aria-posinset, aria-setsize). */
  pos: number
  size: number
}

export type Row = Base &
  (
    | { kind: 'group'; group: LevelGroup }
    | { kind: 'shared'; frames: number; attributes: NamedAttribute[] }
    | { kind: 'attribute'; attribute: NamedAttribute }
    | { kind: 'frame'; frame: LevelFrame; named: NamedAttribute[] }
    | { kind: 'attributes'; attributes: NamedAttribute[] }
    | { kind: 'points'; count: number }
    | { kind: 'pointsHeader'; columns: ChartColumn[] }
    | { kind: 'point'; point: ChartPoint; index: number }
    /** Stands in for a child or point whose page is not loaded yet. */
    | { kind: 'pending'; part: PartRequest }
  )

export const groupId = (path: readonly number[]) => `g:${levelKey(path)}`
export const frameId = (path: readonly number[], index: number) => `f:${frameKey(path, index)}`
const sharedId = (path: readonly number[]) => `s:${levelKey(path)}`

/**
 * The rows of the tree, top to bottom: every node whose parents are open,
 * and a pending row for each child or point whose page is not loaded.
 */
export function buildRows(store: Store, open: ReadonlySet<string>): Row[] {
  const rows: Row[] = []
  const attributeRows = (parent: string, depth: number, list: NamedAttribute[]) => {
    list.forEach((attribute, i) => {
      rows.push({
        kind: 'attribute',
        id: `${parent}@${attribute.name}`,
        depth,
        parent,
        expandable: false,
        pos: i + 1,
        size: list.length,
        attribute,
      })
    })
  }

  const walkPoints = (path: number[], frame: LevelFrame, parent: string, depth: number) => {
    const loaded = store.points.get(frameKey(path, frame.index))
    const size = frame.points + 1
    rows.push({ kind: 'pointsHeader', id: `${parent}^`, depth, parent, expandable: false, pos: 1, size, columns: frame.columns })
    for (let i = 0; i < frame.points; i++) {
      const at = { pos: i + 2, size }
      const page = Math.floor(i / pageSize)
      const data = loaded?.pages.get(page)
      const point = data?.points[i - data.offset]
      const id = `${parent}#${i}`
      if (!point) {
        rows.push({ kind: 'pending', id, depth, parent, expandable: false, ...at, part: { path, frame: frame.index, page } })
      } else {
        rows.push({ kind: 'point', id, depth, parent, expandable: false, ...at, point, index: i })
      }
    }
  }

  const walkLevel = (path: number[], depth: number, parent: string | undefined) => {
    const level = store.levels.get(levelKey(path))
    if (!level) {
      const part = { path, page: 0 }
      rows.push({ kind: 'pending', id: `?${levelKey(path)}`, depth, parent, expandable: false, pos: 1, size: 1, part })
      return
    }
    const hasShared = level.shared.length > 0
    const size = level.total + (hasShared ? 1 : 0)
    if (hasShared) {
      const id = sharedId(path)
      rows.push({
        kind: 'shared',
        id,
        depth,
        parent,
        expandable: true,
        pos: 1,
        size,
        frames: level.frameCount,
        attributes: level.shared,
      })
      if (open.has(id)) attributeRows(id, depth + 1, level.shared)
    }
    for (let i = 0; i < level.total; i++) {
      const page = Math.floor(i / pageSize)
      const data = level.pages.get(page)
      const at = { pos: i + 1 + (hasShared ? 1 : 0), size }
      if (!data) {
        const part = { path, page }
        rows.push({ kind: 'pending', id: `?${levelKey(path)}#${i}`, depth, parent, expandable: false, ...at, part })
        continue
      }
      const group = data.groups?.[i - data.offset]
      if (group) {
        const childPath = [...path, i]
        const id = groupId(childPath)
        rows.push({ kind: 'group', id, depth, parent, expandable: group.frame_count > 0, ...at, group })
        if (open.has(id)) walkLevel(childPath, depth + 1, id)
        continue
      }
      const frame = data.frames?.[i - data.offset]
      if (!frame) continue
      const id = frameId(path, i)
      const own = named(frame.attributes)
      rows.push({
        kind: 'frame',
        id,
        depth,
        parent,
        expandable: own.length > 0 || frame.points > 0,
        ...at,
        frame,
        named: level.total > 1 ? own : [],
      })
      if (!open.has(id)) continue
      const children = (own.length > 0 ? 1 : 0) + (frame.points > 0 ? 1 : 0)
      if (own.length > 0) {
        const attributesId = `a:${frameKey(path, i)}`
        rows.push({
          kind: 'attributes',
          id: attributesId,
          depth: depth + 1,
          parent: id,
          expandable: true,
          pos: 1,
          size: children,
          attributes: own,
        })
        if (open.has(attributesId)) attributeRows(attributesId, depth + 2, own)
      }
      if (frame.points > 0) {
        const pointsId = `p:${frameKey(path, i)}`
        rows.push({
          kind: 'points',
          id: pointsId,
          depth: depth + 1,
          parent: id,
          expandable: true,
          pos: children,
          size: children,
          count: frame.points,
        })
        if (open.has(pointsId)) walkPoints(path, frame, pointsId, depth + 2)
      }
    }
  }

  walkLevel([], 0, undefined)
  return rows
}

/**
 * What is open at first: the first group of each level that is loaded,
 * and the first frame with its attributes and points. Shared attributes
 * start closed.
 */
export function initiallyOpen(store: Store): Set<string> {
  const open = new Set<string>()
  const path: number[] = []
  for (;;) {
    const first = store.levels.get(levelKey(path))?.pages.get(0)
    if (!first) return open
    if (first.groups?.length) {
      path.push(0)
      open.add(groupId(path))
      continue
    }
    if (first.frames?.length) {
      const key = frameKey(path, 0)
      open.add(frameId(path, 0))
      open.add(`a:${key}`)
      open.add(`p:${key}`)
    }
    return open
  }
}

/** The parts the given rows wait for, each once. */
export function pendingParts(rows: readonly Row[]): PartRequest[] {
  const parts = new Map<string, PartRequest>()
  for (const row of rows) {
    if (row.kind === 'pending') parts.set(partKey(row.part), row.part)
  }
  return [...parts.values()]
}

/** What a key does: the row to focus and the row to open or close. */
export function keyTarget(
  key: string,
  rows: readonly Row[],
  current: string | undefined,
  open: ReadonlySet<string>,
): { focus?: string; toggle?: string } | undefined {
  const at = rows.findIndex((r) => r.id === current)
  const row = rows[at]
  if (!row) return undefined
  switch (key) {
    case 'ArrowDown':
      return at + 1 < rows.length ? { focus: rows[at + 1]!.id } : {}
    case 'ArrowUp':
      return at > 0 ? { focus: rows[at - 1]!.id } : {}
    case 'Home':
      return { focus: rows[0]!.id }
    case 'End':
      return { focus: rows.at(-1)!.id }
    case 'ArrowRight':
      if (!row.expandable) return {}
      if (!open.has(row.id)) return { toggle: row.id }
      return rows[at + 1]?.parent === row.id ? { focus: rows[at + 1]!.id } : {}
    case 'ArrowLeft':
      if (row.expandable && open.has(row.id)) return { toggle: row.id }
      return row.parent !== undefined ? { focus: row.parent } : {}
    case 'Enter':
    case ' ':
      return row.expandable ? { toggle: row.id } : {}
    default:
      return undefined
  }
}

/** Whether `store` holds the part `request` asks for. */
export function hasPart(store: Store, request: PartRequest): boolean {
  if (request.frame === undefined) {
    return store.levels.get(levelKey(request.path))?.pages.has(request.page) ?? false
  }
  return store.points.get(frameKey(request.path, request.frame))?.pages.has(request.page) ?? false
}
