// Answers chart runs with `view` from a whole tree, as the server cuts it
// (backend `service::charts::view`, docs/rest/charts.md, "Parts of a node's
// output"), so that tests describe a preview by its full output.
import type { components } from '../api/schema'
import { chartRunEvents, ndjson } from './api'

type Schemas = components['schemas']
type Tree = Schemas['ChartTree']
type Frame = Schemas['ChartFrame']
type Level = Schemas['ChartLevel']
type View = Schemas['ViewRequest']
type Attr = Schemas['AttrJson']

const same = (a: Attr | undefined, b: Attr | undefined) => JSON.stringify(a) === JSON.stringify(b)

function frames(tree: Tree): Frame[] {
  return [...(tree.frames ?? []), ...(tree.groups ?? []).flatMap((g) => frames(g.tree))]
}

function shared(tree: Tree, above: ReadonlySet<string>): Record<string, Attr> {
  const all = frames(tree)
  if (all.length < 2) return {}
  const first = all[0]!.attributes
  return Object.fromEntries(
    Object.entries(first).filter(
      ([name, a]) => !above.has(name) && all.every((f) => same(f.attributes[name], a)),
    ),
  )
}

function page(tree: Tree, above: ReadonlySet<string>, offset: number, limit: number, nest: boolean): Level {
  const common = shared(tree, above)
  const below = new Set([...above, ...Object.keys(common)])
  const level: Level = { total: 0, offset, frame_count: frames(tree).length, shared: common }
  if (tree.groups) {
    level.total = tree.groups.length
    level.groups = tree.groups.slice(offset, offset + limit).map((g, i) => ({
      key: g.key,
      groups: g.tree.groups?.length ?? 0,
      frame_count: frames(g.tree).length,
      ...(nest && offset + i === 0
        ? { level: page(g.tree, new Set([...below, ...g.key.map((k) => k.name)]), 0, limit, true) }
        : {}),
    }))
  } else {
    const list = tree.frames ?? []
    level.total = list.length
    level.frames = list.slice(offset, offset + limit).map((f, i) => ({
      index: offset + i,
      attributes: Object.fromEntries(Object.entries(f.attributes).filter(([name]) => !below.has(name))),
      columns: f.columns,
      points: f.points.length,
      ...(f.input ? { input: f.input } : {}),
    }))
  }
  return level
}

/** The events of a run with `view` on a node whose output is `tree`. */
export function chartViewEvents(tree: Tree, view: View, fingerprint = 'print') {
  let level = tree
  const above = new Set<string>()
  for (const i of view.path ?? []) {
    Object.keys(shared(level, above)).forEach((n) => above.add(n))
    const group = level.groups![i]!
    group.key.forEach((k) => above.add(k.name))
    level = group.tree
  }
  const offset = view.offset ?? 0
  const limit = view.limit ?? 100
  const answer =
    view.frame === undefined || view.frame === null
      ? { type: 'level', node: 'n', fingerprint, level: page(level, above, offset, limit, true), excluded: {} }
      : (() => {
          const frame = level.frames![view.frame]!
          return {
            type: 'points',
            node: 'n',
            fingerprint,
            points: {
              total: frame.points.length,
              offset,
              columns: frame.columns,
              points: frame.points.slice(offset, offset + limit),
            },
          }
        })()
  return [
    { type: 'start', node: 'n', partial: true, sources: [], total_samples: 2 },
    answer,
    { type: 'done' },
  ]
}

/**
 * A handler for `/ui/api/v1/charts/run` whose node gives `tree`: parts for
 * a run with `view`, the whole result otherwise. `seen` collects the
 * request bodies.
 */
export function previewRun(tree: Tree, seen: Record<string, unknown>[] = []) {
  return async (_: URL, request: Request) => {
    const body = (await request.json()) as { view?: View }
    seen.push(body)
    return ndjson(body.view ? chartViewEvents(tree, body.view) : chartRunEvents(tree))
  }
}
