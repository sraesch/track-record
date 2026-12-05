import { createContext, useContext } from 'react'
import { type DslNames, toProblems } from '../../../dsl/syntax'
import type { ChartProblem, NodeShape, NodeType, Variable } from '../model/types'

/** What the fields of a node's form need besides their value. */
export type FormContextValue = {
  /** Id of the node the form edits. */
  node: string
  /** Type of the node, for the links to the help on its settings. */
  type: NodeType | undefined
  /** The node's problems, from the last validation of the current spec. */
  problems: readonly ChartProblem[]
  /** The shape of the node's input (one input), as validation infers it. */
  input: NodeShape | undefined
  /** The variables of the chart. */
  variables: readonly Variable[]
  /** Metrics and derived metrics, for metric expressions. */
  names: DslNames
}

export const FormContext = createContext<FormContextValue>({
  node: '',
  type: undefined,
  problems: [],
  input: undefined,
  variables: [],
  names: { metrics: [], derived: [] },
})

export const useFormContext = () => useContext(FormContext)

/** The messages of problems as one text for a field's error. */
export function problemText(problems: readonly ChartProblem[]): string | undefined {
  return problems.length ? problems.map((p) => p.message).join(' · ') : undefined
}

/** The problems of an expression at their places, where the server gave them. */
export function spanProblems(text: string, problems: readonly ChartProblem[]) {
  return toProblems(
    text,
    problems.flatMap((p) =>
      typeof p.start === 'number' && typeof p.end === 'number'
        ? [{ start: p.start, end: p.end, message: p.message }]
        : [],
    ),
  )
}
