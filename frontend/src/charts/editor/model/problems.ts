// The problems of a validation (POST /charts/validate, docs/rest/chart-spec.md
// "Spec"), sorted to where the editor shows them: the spec, a node, or a
// setting of a node.
import { upstream } from './graph'
import type { ChartProblem, EditorSpec } from './types'

export type ProblemIndex = {
  /** Problems of the whole spec, and of nodes that do not exist. */
  spec: ChartProblem[]
  byNode: ReadonlyMap<string, ChartProblem[]>
}

export const noProblems: ProblemIndex = { spec: [], byNode: new Map() }

export function indexProblems(
  spec: EditorSpec,
  problems: readonly ChartProblem[],
): ProblemIndex {
  const ids = new Set(spec.nodes.map((n) => n.id))
  const out: ChartProblem[] = []
  const byNode = new Map<string, ChartProblem[]>()
  for (const problem of problems) {
    const node = problem.node ?? undefined
    if (node === undefined || !ids.has(node)) {
      out.push(problem)
      continue
    }
    byNode.set(node, [...(byNode.get(node) ?? []), problem])
  }
  return { spec: out, byNode }
}

/**
 * The problems of a setting: those whose path is `path` or lies inside it
 * (`filter` holds `filter.sut_branch`, `conditions` holds
 * `conditions[0].value`).
 */
export function problemsAt(
  problems: readonly ChartProblem[] | undefined,
  path: string,
): ChartProblem[] {
  return (problems ?? []).filter((p) => {
    const setting = p.setting ?? ''
    return (
      setting === path ||
      setting.startsWith(`${path}.`) ||
      setting.startsWith(`${path}[`)
    )
  })
}

/** The problems of a node that no field of its form shows. */
export function otherProblems(
  problems: readonly ChartProblem[] | undefined,
  shown: readonly string[],
): ChartProblem[] {
  return (problems ?? []).filter(
    (p) => !shown.some((path) => problemsAt([p], path).length > 0),
  )
}

/**
 * Whether a problem of the spec is about its list of nodes (`nodes`): a
 * missing visualization or a graph over its limits. In a previewable spec
 * it can only be the missing visualization, which a preview does not need.
 */
function isNodesProblem(problem: ChartProblem): boolean {
  return problem.setting === 'nodes'
}

/**
 * Whether the problems of a previewable spec stop a preview of node `id`: a
 * preview runs only the nodes `id` needs, so problems of the spec itself and
 * of those nodes stop it, and problems of other nodes do not, nor a missing
 * visualization (docs/rest/chart-spec.md, "Evaluation").
 */
export function blocksPreview(
  spec: EditorSpec,
  index: ProblemIndex,
  id: string,
): boolean {
  if (index.spec.some((p) => !isNodesProblem(p))) return true
  return [id, ...upstream(spec, id)].some((n) => index.byNode.has(n))
}
