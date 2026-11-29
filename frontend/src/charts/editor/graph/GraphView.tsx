import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBoundary } from '../../../pages/ErrorBoundary'
import { Alert, Skeleton } from '../../../ui'
import type { EditorSpec, Position } from '../model/types'

// React Flow is loaded with the first graph, as its own chunk (ADR 0024,
// vite.config.ts). Tests replace GraphCanvas with src/test/fakeGraph.tsx.
const GraphCanvas = lazy(() =>
  import('./GraphCanvas').then((module) => ({ default: module.GraphCanvas })),
)

export type GraphViewProps = {
  spec: EditorSpec
  selected: string | undefined
  /** Problems per node id. */
  problemCounts: Readonly<Record<string, number>>
  onSelect: (id: string | undefined) => void
  onMove: (id: string, position: Position) => void
  /** `input` names the input of a match; a new one when left out. */
  onConnect: (from: string, to: string, input?: string) => void
  onRemove: (id: string) => void
  /** Accessible name of the canvas. */
  label: string
}

const canvasHeight = 420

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
      <Suspense fallback={<Skeleton height={canvasHeight} label={t('common.loading')} />}>
        <GraphCanvas {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
