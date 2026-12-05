// Changes to the graph of a chart (docs/rest/chart-spec.md, "Spec"; ADR 0024):
// adding, connecting, renaming, moving and removing nodes. Pure: each takes a
// spec and returns a new one, so the editor can keep its state in a reducer.
import { attributePrefixes, tokenize } from '../../../dsl/syntax'
import { isNodeType, isVisualization, nodeTypeInfo } from './catalogue'
import { columnWidth, rowHeight } from './layout'
import {
  type EditorSpec,
  envelopeKeys,
  isVar,
  type NodeType,
  type Position,
  type SpecNode,
  type Variable,
} from './types'

/**
 * A spec the editor can change: an object with `nodes`, each with a string
 * `id` and a known `type`. Anything else (e.g. JSON that is not a chart) is
 * undefined; the editor then says why. Other keys of a node are kept.
 */
export function toEditorSpec(value: unknown): EditorSpec | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined
  }
  const { nodes, variables, ...rest } = value as Record<string, unknown>
  if (!Array.isArray(nodes)) return undefined
  const ok = nodes.every(
    (n) =>
      typeof n === 'object' &&
      n !== null &&
      typeof (n as SpecNode).id === 'string' &&
      isNodeType((n as SpecNode).type),
  )
  if (!ok) return undefined
  if (variables !== undefined && !Array.isArray(variables)) return undefined
  return {
    ...rest,
    format: typeof rest.format === 'number' ? rest.format : 1,
    ...(variables ? { variables: variables as Variable[] } : {}),
    nodes: nodes as SpecNode[],
  } as EditorSpec
}

export function findNode(spec: EditorSpec, id: string): SpecNode | undefined {
  return spec.nodes.find((n) => n.id === id)
}

/** The ids a node reads, `a` first for a match. */
export function inputIds(node: SpecNode): string[] {
  const out: string[] = []
  if (typeof node.input === 'string') out.push(node.input)
  if (node.inputs) {
    const { a, ...others } = node.inputs
    if (typeof a === 'string') out.push(a)
    out.push(...Object.values(others).filter((v) => typeof v === 'string'))
  }
  return out
}

/** The connections of the graph: from the node read to the node reading it. */
export type Edge = { from: string; to: string; input?: string }

export function edgesOf(spec: EditorSpec): Edge[] {
  const ids = new Set(spec.nodes.map((n) => n.id))
  return spec.nodes.flatMap((node): Edge[] => {
    const edges: Edge[] = []
    if (typeof node.input === 'string' && ids.has(node.input)) {
      edges.push({ from: node.input, to: node.id })
    }
    for (const [name, from] of Object.entries(node.inputs ?? {})) {
      if (ids.has(from)) edges.push({ from, to: node.id, input: name })
    }
    return edges
  })
}

/** Every node `id` reads, directly or not; safe with cycles. */
export function upstream(spec: EditorSpec, id: string): Set<string> {
  const seen = new Set<string>()
  const todo = [id]
  while (todo.length > 0) {
    const node = findNode(spec, todo.pop() as string)
    if (!node) continue
    for (const input of inputIds(node)) {
      if (!seen.has(input)) {
        seen.add(input)
        todo.push(input)
      }
    }
  }
  seen.delete(id)
  return seen
}

/** The nodes that read `id`, directly. */
export function consumers(spec: EditorSpec, id: string): SpecNode[] {
  return spec.nodes.filter((n) => inputIds(n).includes(id))
}

/**
 * Whether `to` may read `from`: both exist, a visualization is read by
 * nothing, a source reads nothing, and the connection makes no cycle.
 */
export function connectable(spec: EditorSpec, from: string, to: string): boolean {
  const a = findNode(spec, from)
  const b = findNode(spec, to)
  if (!a || !b || from === to) return false
  if (isVisualization(a.type)) return false
  if (nodeTypeInfo(b.type).inputs === 'none') return false
  return !upstream(spec, from).has(to)
}

const mapNode = (
  spec: EditorSpec,
  id: string,
  change: (node: SpecNode) => SpecNode,
): EditorSpec => ({
  ...spec,
  nodes: spec.nodes.map((n) => (n.id === id ? change(n) : n)),
})

/** An id not yet used: `reduce`, then `reduce_2`, `reduce_3`, … */
export function freeId(spec: EditorSpec, base: string): string {
  const used = new Set(spec.nodes.map((n) => n.id))
  if (!used.has(base)) return base
  for (let i = 2; ; i++) {
    const id = `${base}_${i}`
    if (!used.has(id)) return id
  }
}

/** Where a new node goes: right of the one it reads, else right of all. */
function placeNew(spec: EditorSpec, after: SpecNode | undefined): Position {
  const taken = spec.nodes.flatMap((n) => (n.position ? [n.position] : []))
  const free = (p: Position): Position => {
    let y = p.y
    while (taken.some((t) => Math.abs(t.x - p.x) < columnWidth / 2 && Math.abs(t.y - y) < rowHeight / 2)) {
      y += rowHeight
    }
    return { x: p.x, y }
  }
  if (after?.position) {
    return free({ x: after.position.x + columnWidth, y: after.position.y })
  }
  const right = taken.length ? Math.max(...taken.map((t) => t.x)) + columnWidth : 0
  return free({ x: after ? right : 0, y: 0 })
}

/**
 * Adds a node of `type` with the settings it starts with. It reads `after`
 * where it can (a source reads nothing; a match reads it as `a`).
 */
export function addNode(
  spec: EditorSpec,
  type: NodeType,
  after?: string,
  /** Where it was dropped on the canvas; placed next to its input otherwise. */
  at?: Position,
): { spec: EditorSpec; id: string } {
  const info = nodeTypeInfo(type)
  const id = freeId(spec, type)
  const from = after !== undefined ? findNode(spec, after) : undefined
  const reads = from && !isVisualization(from.type) ? from : undefined
  const node: SpecNode = {
    id,
    type,
    ...(info.inputs === 'one' && reads ? { input: reads.id } : {}),
    ...(info.inputs === 'named' ? { inputs: reads ? { a: reads.id } : {} } : {}),
    position: at ?? placeNew(spec, reads ?? (info.inputs === 'none' ? undefined : from)),
    ...info.initial(),
  }
  return { spec: { ...spec, nodes: [...spec.nodes, node] }, id }
}

/** Removes a node; the nodes that read it lose that input. */
export function removeNode(spec: EditorSpec, id: string): EditorSpec {
  return {
    ...spec,
    nodes: spec.nodes
      .filter((n) => n.id !== id)
      .map((n) => {
        let node = n
        if (node.input === id) {
          const { input: _, ...rest } = node
          node = rest as SpecNode
        }
        if (node.inputs && Object.values(node.inputs).includes(id)) {
          node = {
            ...node,
            inputs: Object.fromEntries(
              Object.entries(node.inputs).filter(([, from]) => from !== id),
            ),
          }
        }
        return node
      }),
  }
}

/** Why a new id cannot be used, or undefined. */
export function idProblem(
  spec: EditorSpec,
  id: string,
  next: string,
): 'empty' | 'taken' | undefined {
  if (next.trim() === '') return 'empty'
  if (next !== id && spec.nodes.some((n) => n.id === next)) return 'taken'
  return undefined
}

/** Renames a node and the inputs that name it. */
export function renameNode(spec: EditorSpec, id: string, next: string): EditorSpec {
  if (id === next || idProblem(spec, id, next)) return spec
  return {
    ...spec,
    nodes: spec.nodes.map((n) => {
      let node = n.id === id ? { ...n, id: next } : n
      if (node.input === id) node = { ...node, input: next }
      if (node.inputs && Object.values(node.inputs).includes(id)) {
        node = {
          ...node,
          inputs: Object.fromEntries(
            Object.entries(node.inputs).map(([name, from]) => [
              name,
              from === id ? next : from,
            ]),
          ),
        }
      }
      return node
    }),
  }
}

/** Sets or clears the one input of a node. */
export function setInput(
  spec: EditorSpec,
  id: string,
  input: string | undefined,
): EditorSpec {
  return mapNode(spec, id, (node) => {
    const { input: _, ...rest } = node
    return (input === undefined ? rest : { ...rest, input }) as SpecNode
  })
}

/** Sets or clears a named input of a match. */
export function setMatchInput(
  spec: EditorSpec,
  id: string,
  name: string,
  input: string | undefined,
): EditorSpec {
  return mapNode(spec, id, (node) => {
    const inputs = { ...node.inputs }
    if (input === undefined) delete inputs[name]
    else inputs[name] = input
    return { ...node, inputs }
  })
}

const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/

/** Why a name cannot name an input of a match, or undefined. */
export function inputNameProblem(
  names: readonly string[],
  name: string,
  current?: string,
): 'identifier' | 'reserved' | 'taken' | undefined {
  if (!identifier.test(name)) return 'identifier'
  if (name === 'x' || (attributePrefixes as readonly string[]).includes(name)) {
    return 'reserved'
  }
  if (name !== current && names.includes(name)) return 'taken'
  return undefined
}

/** The next free input name of a match: `b`, `c`, … */
export function nextInputName(names: readonly string[]): string {
  for (const letter of 'abcdefghijklmnopqrstuvwyz') {
    if (!names.includes(letter)) return letter
  }
  for (let i = 2; ; i++) {
    if (!names.includes(`in${i}`)) return `in${i}`
  }
}

/**
 * Renames an input of a match, keeping the node it reads, and the
 * references to it in the nodes below: input names in combine expressions
 * (`b.mean`, `b`) and prefixed names in their other settings (`b.mean`,
 * `b.param.x`).
 */
export function renameMatchInput(
  spec: EditorSpec,
  id: string,
  name: string,
  next: string,
): EditorSpec {
  const match = findNode(spec, id)
  const names = Object.keys(match?.inputs ?? {})
  if (!match || name === next || inputNameProblem(names, next, name)) return spec
  const below = downstream(spec, id)
  const rewrite = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return value.startsWith(`${name}.`) ? next + value.slice(name.length) : value
    }
    if (isVar(value)) return value
    if (Array.isArray(value)) return value.map(rewrite)
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v)]))
    }
    return value
  }
  return {
    ...spec,
    nodes: spec.nodes.map((node) => {
      if (node.id === id) {
        return {
          ...node,
          inputs: Object.fromEntries(
            Object.entries(node.inputs ?? {}).map(([n, from]) => [n === name ? next : n, from]),
          ),
        }
      }
      if (!below.has(node.id)) return node
      const out: SpecNode = { ...node }
      for (const [key, value] of Object.entries(node)) {
        if (['id', 'type', 'input', 'inputs', 'position'].includes(key)) continue
        out[key] =
          node.type === 'combine' && key === 'expressions' && Array.isArray(value)
            ? value.map((e: unknown) =>
                typeof e === 'object' && e !== null && 'expression' in e &&
                typeof (e as { expression: unknown }).expression === 'string'
                  ? {
                      ...e,
                      expression: renameInput(
                        (e as { expression: string }).expression,
                        name,
                        next,
                      ),
                    }
                  : rewrite(e),
              )
            : rewrite(value)
      }
      return out
    }),
  }
}

/** The ids of the nodes that read `id`, directly or through others. */
function downstream(spec: EditorSpec, id: string): Set<string> {
  const out = new Set<string>()
  let frontier = [id]
  while (frontier.length > 0) {
    const reached = spec.nodes
      .filter((n) => !out.has(n.id) && inputIds(n).some((i) => frontier.includes(i)))
      .map((n) => n.id)
    reached.forEach((r) => out.add(r))
    frontier = reached
  }
  return out
}

/**
 * Renames the input `name` in a combine expression: the name on its own
 * (`a - b`) or before a dot (`b.mean`), never after one (`a.b`) or as a
 * function.
 */
export function renameInput(expression: string, name: string, next: string): string {
  let out = ''
  let at = 0
  for (const token of tokenize(expression, 'columns', [name])) {
    const word = expression.slice(token.from, token.to)
    const afterDot = /\.\s*$/.test(expression.slice(0, token.from))
    if (
      word === name &&
      (token.type === 'name' || token.type === 'keyword') &&
      !afterDot
    ) {
      out += expression.slice(at, token.from) + next
      at = token.to
    }
  }
  return out + expression.slice(at)
}

/**
 * Connects `from` to `to` as the canvas does it: as the input of `to`, or,
 * for a match, as the named input (`a` if it has none yet, else the next
 * free name). Nothing changes if the connection is not allowed.
 */
export function connect(
  spec: EditorSpec,
  from: string,
  to: string,
  input?: string,
): EditorSpec {
  if (!connectable(spec, from, to)) return spec
  const node = findNode(spec, to) as SpecNode
  if (nodeTypeInfo(node.type).inputs === 'named') {
    const names = Object.keys(node.inputs ?? {})
    const name = input ?? (names.includes('a') ? nextInputName(names) : 'a')
    return setMatchInput(spec, to, name, from)
  }
  return setInput(spec, to, from)
}

/** Moves a node; a width it was resized to stays. */
export function moveNode(spec: EditorSpec, id: string, position: Position): EditorSpec {
  return mapNode(spec, id, (node) => ({
    ...node,
    position: {
      ...node.position,
      x: Math.round(position.x),
      y: Math.round(position.y),
    },
  }))
}

/** The narrowest and widest a node can be resized to on the canvas. */
export const nodeWidths = { min: 232, max: 960 } as const

/**
 * Sets the width of a node on the canvas, within `nodeWidths`;
 * `undefined` makes it as wide as its content again.
 */
export function resizeNode(spec: EditorSpec, id: string, width: number | undefined): EditorSpec {
  return mapNode(spec, id, (node) => {
    const position = { x: node.position?.x ?? 0, y: node.position?.y ?? 0 }
    if (width === undefined) return { ...node, position }
    const clamped = Math.min(nodeWidths.max, Math.max(nodeWidths.min, Math.round(width)))
    return { ...node, position: { ...position, width: clamped } }
  })
}

/** Sets a setting of a node; `undefined` removes it. */
export function setSetting(
  spec: EditorSpec,
  id: string,
  name: string,
  value: unknown,
): EditorSpec {
  if ((envelopeKeys as readonly string[]).includes(name)) {
    throw new Error(`${name} is not a setting`)
  }
  return mapNode(spec, id, (node) => {
    const next: SpecNode = { ...node }
    if (value === undefined) delete next[name]
    else next[name] = value
    return next
  })
}

/** Replaces the settings of a node at once (e.g. to switch a form's mode). */
export function setSettings(
  spec: EditorSpec,
  id: string,
  change: (settings: Record<string, unknown>) => Record<string, unknown>,
): EditorSpec {
  return mapNode(spec, id, (node) => {
    const envelope: Record<string, unknown> = {}
    const settings: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(node)) {
      if ((envelopeKeys as readonly string[]).includes(key)) envelope[key] = value
      else settings[key] = value
    }
    return { ...envelope, ...change(settings) } as SpecNode
  })
}

/** The variables of a spec, replaced. */
export function setVariables(spec: EditorSpec, variables: Variable[]): EditorSpec {
  const { variables: _, ...rest } = spec
  return variables.length ? { ...rest, variables } : (rest as EditorSpec)
}

/** The settings of a node, without its envelope. */
export function settingsOf(node: SpecNode): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(node).filter(
      ([key]) => !(envelopeKeys as readonly string[]).includes(key),
    ),
  )
}

/** The spec without the positions of its nodes: what evaluation reads. */
export function withoutPositions(spec: EditorSpec): EditorSpec {
  return {
    ...spec,
    nodes: spec.nodes.map((node) => {
      const out: SpecNode = { ...node }
      delete out.position
      return out
    }),
  }
}

const isVarOf = (value: unknown, name: string) => isVar(value) && value.var === name

/**
 * Renames a variable and every setting that it stands for (`{"var":
 * name}`, also inside run filters and lists of attributes).
 */
export function renameVariable(spec: EditorSpec, name: string, next: string): EditorSpec {
  const rewrite = (value: unknown): unknown => {
    if (isVarOf(value, name)) return { var: next }
    if (Array.isArray(value)) return value.map(rewrite)
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v)]))
    }
    return value
  }
  return {
    ...spec,
    ...(spec.variables
      ? { variables: spec.variables.map((v) => (v.name === name ? { ...v, name: next } : v)) }
      : {}),
    nodes: spec.nodes.map((node) => {
      const out: SpecNode = { ...node }
      for (const [key, value] of Object.entries(node)) {
        if (!(envelopeKeys as readonly string[]).includes(key)) out[key] = rewrite(value)
      }
      return out
    }),
  }
}
