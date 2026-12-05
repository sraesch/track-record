// Group levels of a result as panels and colors (docs/rest/chart-spec.md,
// "Visualizations"): the levels of the tree are assigned to the roles in
// `levels`, outermost first. A panel is one small chart per group; a color
// group draws its frames in one color under one name in the legend.
import type { ChartFrame, ChartTree, KeyValue } from './data'
import { frameNames, keyLabel } from './labels'
import type { RenderContext } from './labels'
import type { LevelRole } from './spec'

/** A frame as a chart draws it: its name in the legend and its color. */
export type Series = { frame: ChartFrame; name: string; colorIndex: number }

export type Panel = {
  /** Stable, for React. */
  id: string
  /** The key of the panel's group; empty without a panel level. */
  key: KeyValue[]
  /** The key as text; empty without a panel level. */
  title: string
  series: Series[]
  /** Series are named by color groups; else each frame by what sets it apart. */
  byColor: boolean
}

type Placed = { frame: ChartFrame; panel: KeyValue[]; color?: KeyValue[] }

function place(
  tree: ChartTree,
  levels: readonly LevelRole[],
  depth: number,
  at: { panel: KeyValue[]; color?: KeyValue[] },
  out: Placed[],
) {
  if (tree.frames) {
    for (const frame of tree.frames) out.push({ frame, ...at })
    return
  }
  for (const group of tree.groups ?? []) {
    // Levels beyond the roles are invalid; the server rejects them. If one
    // got through, it is drawn without a role of its own.
    const role = levels[depth]
    const next =
      role === 'panel'
        ? { ...at, panel: [...at.panel, ...group.key] }
        : role === 'color'
          ? { ...at, color: [...(at.color ?? []), ...group.key] }
          : at
    place(group.tree, levels, depth + 1, next, out)
  }
}

/**
 * The panels of a result with their series. Panels keep the order in which
 * their groups first appear. A color belongs to a color group, or to a name
 * where there is no color level, so a line has the same color in every
 * panel.
 */
export function layoutPanels(
  tree: ChartTree,
  levels: readonly LevelRole[],
  { t }: Pick<RenderContext, 't'>,
): Panel[] {
  const placed: Placed[] = []
  place(tree, levels, 0, { panel: [] }, placed)
  const hasColor = placed.some((p) => p.color !== undefined)
  // Frames are named by the same attributes in every panel, and numbered
  // within their panel, so the n-th line has the same name and color in
  // each.
  const counter = new Map<string, number>()
  const numbers = placed.map((p) => {
    const id = JSON.stringify(p.panel)
    const n = (counter.get(id) ?? 0) + 1
    counter.set(id, n)
    return n
  })
  const names = hasColor
    ? placed.map((p) => keyLabel(p.color ?? [], t))
    : frameNames(
        placed.map((p) => p.frame),
        t,
        new Set(placed.flatMap((p) => p.panel.map((k) => k.name))),
        numbers,
      )
  const colorOf = new Map<string, number>()
  const panels = new Map<string, Panel>()
  placed.forEach((p, i) => {
    const name = names[i]!
    const colorKey = hasColor ? JSON.stringify(p.color ?? []) : name
    if (!colorOf.has(colorKey)) colorOf.set(colorKey, colorOf.size)
    const id = JSON.stringify(p.panel)
    let panel = panels.get(id)
    if (!panel) {
      panel = {
        id,
        key: p.panel,
        title: keyLabel(p.panel, t),
        series: [],
        byColor: hasColor,
      }
      panels.set(id, panel)
    }
    panel.series.push({
      frame: p.frame,
      name,
      colorIndex: colorOf.get(colorKey)!,
    })
  })
  return [...panels.values()]
}
