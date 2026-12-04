import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBoundary } from '../../../pages/ErrorBoundary'
import { Alert, Skeleton } from '../../../ui'
import type { EditorSpec, NodeType, Position } from '../model/types'
import type { NodeEditingProps } from './nodeEditingContext'

// React Flow is loaded with the first graph, as its own chunk (ADR 0024,
// vite.config.ts). Tests replace GraphCanvas with src/test/fakeGraph.tsx.
const GraphCanvas = lazy(() =>
  import('./GraphCanvas').then((module) => ({ default: module.GraphCanvas })),
)

export type GraphViewProps = NodeEditingProps & {
  spec: EditorSpec
  selected: string | undefined
  /** Problems per node id. */
  problemCounts: Readonly<Record<string, number>>
  onSelect: (id: string | undefined) => void
  onMove: (id: string, position: Position) => void
  /** A node was resized; `undefined` sizes it to its content again. */
  onResize: (id: string, width: number | undefined) => void
  /** `input` names the input of a match; a new one when left out. */
  onConnect: (from: string, to: string, input?: string) => void
  onRemove: (id: string) => void
  /** A node type of the palette was dropped at a place of the graph. */
  onDrop?: (type: NodeType, position: Position) => void
  /** Accessible name of the canvas. */
  label: string
}

/**
 * The canvas of the graph. If its chunk cannot be loaded, the editor works
 * on with the node list and the forms.
 */
export function GraphView(props: GraphViewProps) {
  const { t } = useTranslation()
  return (
    <ErrorBoundary
      fallback={() => <Alert tone="warning">{t('chartEditor.graph.failed')}</Alert>}
    >
      <Suspense
        fallback={
          <div className="tr-editor-canvas">
            <Skeleton height="100%" label={t('common.loading')} />
          </div>
        }
      >
        <GraphCanvas {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
