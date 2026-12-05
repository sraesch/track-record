// The preview of a node as a tree (FR-23, docs/rest/chart-spec.md, "Frames,
// points and groups"): groups, frames, their attributes and points. Pure, so
// that what is shown, hoisted and open at first is tested without React.
import type { ChartFrame, ChartGroup, ChartTree } from '../../render/data'

type Attribute = ChartFrame['attributes'][string]
export type NamedAttribute = { name: string; attribute: Attribute }

/** Points shown per frame; the rest are counted. */
export const pointsShown = 20
/** Groups or frames shown per level; the rest are counted. */
export const framesShown = 20

export type TreeNode =
  /** A group with its key; its children are its groups or frames. */
  | { kind: 'group'; id: string; group: ChartGroup; groups: number; frames: number; children: TreeNode[] }
  /** Attributes that every frame below the parent has with one value. */
  | { kind: 'shared'; id: string; frames: number; attributes: NamedAttribute[] }
  /**
   * A frame, named by the attributes it shows itself when it has
   * siblings (the others are shown further up).
   */
  | { kind: 'frame'; id: string; frame: ChartFrame; n: number; named: NamedAttribute[]; children: TreeNode[] }
  /** The attributes of a frame that are not shown further up. */
  | { kind: 'attributes'; id: string; attributes: NamedAttribute[] }
  /** The points of a frame, drawn as a table. */
  | { kind: 'points'; id: string; frame: ChartFrame; n: number }
  /** Groups or frames that are not shown, counted. */
  | { kind: 'more'; id: string; count: number }

/** The frames of a tree, all levels down. */
export function allFrames(tree: ChartTree): ChartFrame[] {
  return [...(tree.frames ?? []), ...(tree.groups ?? []).flatMap((g) => allFrames(g.tree))]
}

function same(a: Attribute | undefined, b: Attribute | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * The attributes all `frames` have with the same value and unit, by name.
 * None for fewer than two frames: a single frame shows its own.
 */
export function sharedAttributes(frames: readonly ChartFrame[]): NamedAttribute[] {
  if (frames.length < 2) return []
  const first = frames[0]!.attributes
  return Object.keys(first)
    .filter((name) => frames.every((f) => same(f.attributes[name], first[name])))
    .sort()
    .map((name) => ({ name, attribute: first[name]! }))
}

/** The tree of `tree`: what the preview shows, hoisting shared attributes. */
export function buildTree(tree: ChartTree): TreeNode[] {
  return level(tree, '', new Set())
}

function level(tree: ChartTree, path: string, above: ReadonlySet<string>): TreeNode[] {
  const nodes: TreeNode[] = []
  const hoisted = new Set(above)
  const shared = sharedAttributes(allFrames(tree)).filter((a) => !above.has(a.name))
  if (shared.length > 0) {
    nodes.push({ kind: 'shared', id: `${path}shared`, frames: allFrames(tree).length, attributes: shared })
    shared.forEach((a) => hoisted.add(a.name))
  }
  const groups = tree.groups ?? []
  if (groups.length > 0) {
    groups.slice(0, framesShown).forEach((group, i) => {
      const id = `${path}g${i}`
      // The key names the group already.
      const below = new Set([...hoisted, ...group.key.map((k) => k.name)])
      nodes.push({
        kind: 'group',
        id,
        group,
        groups: group.tree.groups?.length ?? 0,
        frames: group.tree.frames?.length ?? 0,
        children: level(group.tree, `${id}/`, below),
      })
    })
    if (groups.length > framesShown) {
      nodes.push({ kind: 'more', id: `${path}more`, count: groups.length - framesShown })
    }
    return nodes
  }
  const frames = tree.frames ?? []
  frames.slice(0, framesShown).forEach((frame, i) => {
    const id = `${path}f${i}`
    const own = Object.keys(frame.attributes)
      .filter((name) => !hoisted.has(name))
      .sort()
      .map((name) => ({ name, attribute: frame.attributes[name]! }))
    const children: TreeNode[] = []
    if (own.length > 0) children.push({ kind: 'attributes', id: `${id}/attributes`, attributes: own })
    if (frame.points.length > 0) children.push({ kind: 'points', id: `${id}/points`, frame, n: i + 1 })
    nodes.push({ kind: 'frame', id, frame, n: i + 1, named: frames.length > 1 ? own : [], children })
  })
  if (frames.length > framesShown) {
    nodes.push({ kind: 'more', id: `${path}more`, count: frames.length - framesShown })
  }
  return nodes
}

/** Whether a node can be opened. */
export function hasChildren(node: TreeNode): boolean {
  switch (node.kind) {
    case 'group':
    case 'frame':
      return node.children.length > 0
    case 'shared':
    case 'attributes':
    case 'points':
      return true
    case 'more':
      return false
  }
}

/** The nodes below `node` in the tree (attributes are leaves of their own). */
export function childrenOf(node: TreeNode): TreeNode[] {
  return node.kind === 'group' || node.kind === 'frame' ? node.children : []
}

/**
 * What is open at first: the first group of each level, the first frame
 * and its attributes and points. Shared attributes start closed.
 */
export function initiallyOpen(nodes: readonly TreeNode[]): Set<string> {
  const open = new Set<string>()
  let list = nodes
  for (;;) {
    const first = list.find((n) => n.kind === 'group' || n.kind === 'frame')
    if (!first) return open
    open.add(first.id)
    if (first.kind === 'frame') {
      first.children.forEach((c) => open.add(c.id))
      return open
    }
    list = first.children
  }
}

/** A row the tree shows, for moving with the keyboard. */
export type Row = { id: string; parent: string | undefined; expandable: boolean }

/** The id of the row of attribute `name` in a shared or attributes node. */
export function attributeId(node: TreeNode, name: string): string {
  return `${node.id}/@${name}`
}

/**
 * The rows that can be focused, top to bottom: every node whose parents
 * are open, and the attributes of open attribute nodes. Rows of `more` and
 * the table of points are not focused.
 */
export function visibleRows(nodes: readonly TreeNode[], open: ReadonlySet<string>): Row[] {
  const rows: Row[] = []
  const walk = (list: readonly TreeNode[], parent: string | undefined) => {
    for (const node of list) {
      if (node.kind === 'more') continue
      rows.push({ id: node.id, parent, expandable: hasChildren(node) })
      if (!open.has(node.id)) continue
      if (node.kind === 'shared' || node.kind === 'attributes') {
        for (const a of node.attributes) {
          rows.push({ id: attributeId(node, a.name), parent: node.id, expandable: false })
        }
      }
      walk(childrenOf(node), node.id)
    }
  }
  walk(nodes, undefined)
  return rows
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
      // The first row below it, if it has one that is focused.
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
