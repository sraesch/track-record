// The state of the chart editor: what a save sends (title, description,
// spec) and the selected node. Pure, so the editor keeps it in a reducer.
import { findNode } from './model/graph'
import { withPositions } from './model/layout'
import type { EditorSpec } from './model/types'

/** Id of the heading of the node list; the focus goes there after a node is removed. */
export const nodesHeading = 'tr-editor-nodes-title'

export type EditorState = {
  title: string
  description: string
  spec: EditorSpec
  /** The node whose form and preview are shown; none shows the chart's settings. */
  selected: string | undefined
}

export type EditorAction =
  | { type: 'title'; value: string }
  | { type: 'description'; value: string }
  /** A changed spec; `selected` changes the selection too. */
  | { type: 'spec'; spec: EditorSpec; selected?: string | null }
  | { type: 'select'; id: string | undefined }
  /** A spec from elsewhere (JSON): nodes without a position get one. */
  | { type: 'replace'; spec: EditorSpec }

export function initialState(title: string, description: string, spec: EditorSpec): EditorState {
  return { title, description, spec: withPositions(spec), selected: undefined }
}

/** The selection, if its node still exists. */
const keep = (spec: EditorSpec, id: string | undefined) =>
  id !== undefined && findNode(spec, id) ? id : undefined

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'title':
      return { ...state, title: action.value }
    case 'description':
      return { ...state, description: action.value }
    case 'spec': {
      const selected =
        action.selected === null
          ? undefined
          : keep(action.spec, action.selected ?? state.selected)
      return { ...state, spec: action.spec, selected }
    }
    case 'select':
      return { ...state, selected: keep(state.spec, action.id) }
    case 'replace': {
      const spec = withPositions(action.spec)
      return { ...state, spec, selected: keep(spec, state.selected) }
    }
  }
}

/** What a save sends, to tell whether anything changed. */
export function saved(state: EditorState) {
  return JSON.stringify({
    title: state.title.trim(),
    description: state.description.trim(),
    spec: state.spec,
  })
}
