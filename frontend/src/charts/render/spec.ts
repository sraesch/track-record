// The visualization of a chart spec (ADR 0022, "Visualizations" and
// "Format 1"), as `track-record-core::chart::spec` reads it. The result of
// a run carries no settings, so the renderer reads them from the spec it
// ran, with the values of its variables put in.

/** A setting given by a variable of the chart. */
export type Var = { var: string }

/** A literal value or a variable. */
export type Setting<T> = T | Var

/** What a group level becomes, outermost first. */
export type LevelRole = 'panel' | 'color'

/** Group levels by default, outermost first. */
export const defaultLevels: readonly LevelRole[] = ['panel', 'color']

export type AxisSetting = { unit?: Setting<string>; log?: boolean }

type Common = {
  id: string
  input?: string
  levels?: LevelRole[]
  axes?: Record<string, AxisSetting>
}

export type LineNode = Common & {
  type: 'line'
  x: Setting<string>
  y: Setting<string>
  low?: Setting<string>
  high?: Setting<string>
  marks?: Setting<string[]>
  annotations?: boolean
}
export type ScatterNode = Common & {
  type: 'scatter'
  x: Setting<string>
  y: Setting<string>
}
export type BarNode = Common & {
  type: 'bar'
  category: Setting<string>
  value: Setting<string>
  low?: Setting<string>
  high?: Setting<string>
}
export type BoxNode = Common & {
  type: 'box'
  category: Setting<string>
  value: Setting<string>
}
export type HeatmapNode = Common & {
  type: 'heatmap'
  x: Setting<string>
  y: Setting<string>
  value: Setting<string>
}
export type ValueNode = Common & {
  type: 'value'
  value: Setting<string>
  compare?: Setting<string>
}
export type TableNode = Omit<Common, 'axes'> & {
  type: 'table'
  columns: Setting<string[]>
  across?: Setting<string>
  differs?: Setting<string[]>
}

/** The last node of a graph, as the spec holds it. */
export type VisualizationNode =
  | LineNode
  | ScatterNode
  | BarNode
  | BoxNode
  | HeatmapNode
  | ValueNode
  | TableNode

export type VisualizationType = VisualizationNode['type']

export const visualizationTypes: readonly VisualizationType[] = [
  'line',
  'scatter',
  'bar',
  'box',
  'heatmap',
  'value',
  'table',
]

/** An axis after binding: its unit is the server's business (it converts). */
export type Axis = { log: boolean }

type Bound<T> = {
  [K in Exclude<keyof T, 'levels' | 'axes'>]: T[K] extends
    | Setting<infer U>
    | undefined
    ? U | Extract<T[K], undefined>
    : T[K]
} & { levels: LevelRole[]; axes: Record<string, Axis> }

export type Line = Bound<Omit<LineNode, 'marks'>> & { marks: string[] }
export type Scatter = Bound<ScatterNode>
export type Bar = Bound<BarNode>
export type Box = Bound<BoxNode>
export type Heatmap = Bound<HeatmapNode>
export type Value = Bound<ValueNode>
export type Table = Bound<Omit<TableNode, 'differs'>> & { differs: string[] }

/** A visualization with the values of its variables put in. */
export type Visualization = Line | Scatter | Bar | Box | Heatmap | Value | Table

/** A variable of a chart (ADR 0022, "Variables"). */
export type Variable = { name: string; default?: unknown }

function isVar(value: unknown): value is Var {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    typeof (value as { var?: unknown }).var === 'string'
  )
}

function isVisualizationType(type: unknown): type is VisualizationType {
  return visualizationTypes.includes(type as VisualizationType)
}

/** The visualization node of a spec: the node of a chart type. */
export function visualizationOf(spec: {
  nodes?: unknown
}): VisualizationNode | undefined {
  const nodes = Array.isArray(spec.nodes) ? (spec.nodes as unknown[]) : []
  return nodes.find(
    (node): node is VisualizationNode =>
      typeof node === 'object' &&
      node !== null &&
      isVisualizationType((node as { type?: unknown }).type),
  )
}

/**
 * The settings of a visualization with every `{"var": name}` replaced by
 * the value of the variable, or its default, as the server binds a spec
 * for a run. A variable without either is an error: the server rejects
 * such a run before it starts.
 */
export function resolveVisualization(
  node: VisualizationNode,
  values: Readonly<Record<string, unknown>> = {},
  variables: readonly Variable[] = [],
): Visualization {
  const bind = (value: unknown): unknown => {
    if (!isVar(value)) return value
    if (Object.hasOwn(values, value.var)) return values[value.var]
    const declared = variables.find((v) => v.name === value.var)
    if (declared && declared.default !== undefined) return declared.default
    throw new Error(`variable ${JSON.stringify(value.var)} has no value`)
  }
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node)) {
    if (key === 'axes') {
      const axes: Record<string, Axis> = {}
      for (const [role, axis] of Object.entries(value ?? {})) {
        axes[role] = { log: (axis as AxisSetting).log === true }
      }
      out.axes = axes
    } else {
      out[key] = bind(value)
    }
  }
  out.levels ??= [...defaultLevels]
  out.axes ??= {}
  if (node.type === 'line') out.marks ??= []
  if (node.type === 'table') out.differs ??= []
  return out as Visualization
}

/** True if the axis of `role` has a log scale. */
export function isLog(viz: Visualization, role: string): boolean {
  return 'axes' in viz && viz.axes[role]?.log === true
}
