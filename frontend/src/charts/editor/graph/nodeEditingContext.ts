// The context of NodeEditing (NodeEditing.tsx), in a module of its own.
import { createContext, useContext } from 'react'
import type { DslNames } from '../../../dsl/syntax'
import type { SectionName, SettingName } from '../model/catalogue'
import type { ChartProblem, EditorSpec, NodeShape } from '../model/types'

export type NodeEditingProps = {
  spec: EditorSpec
  /** Shapes of the nodes from the last validation of the current spec. */
  shapes: Readonly<Record<string, NodeShape>>
  /** Problems per node id. */
  problems: ReadonlyMap<string, readonly ChartProblem[]>
  names: DslNames
  /** A changed spec; `selected` is the node to select (after a rename). */
  onChange: (spec: EditorSpec, selected?: string) => void
}

export type NodeEditingValue = NodeEditingProps & {
  /** Opens a setting of a node in the dialog. */
  edit: (node: string, setting: SettingName) => void
  /** Whether a section of a node is open; undefined until it is toggled. */
  isOpen: (node: string, section: SectionName) => boolean | undefined
  setOpen: (node: string, section: SectionName, open: boolean) => void
  /** Asks whether to remove a node, and removes it if the answer is yes. */
  remove: (node: string) => void
}

export const NodeEditingContext = createContext<NodeEditingValue | undefined>(undefined)

export function useNodeEditing(): NodeEditingValue {
  const value = useContext(NodeEditingContext)
  if (!value) throw new Error('useNodeEditing outside NodeEditingProvider')
  return value
}

