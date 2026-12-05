import { lazy, Suspense } from 'react'
import { ErrorBoundary } from '../pages/ErrorBoundary'
import { Skeleton } from '../ui'

// Mermaid is large: it is loaded with the first diagram a help page shows
// (ADR 0026).
const MermaidView = lazy(() => import('./MermaidView'))

type Props = {
  source: string
  /** Shown while the diagram loads. */
  loading: string
}

/**
 * A ```mermaid block of a help page. While Mermaid loads, or if it cannot
 * be loaded or the source is invalid, the page shows the source as code
 * instead, which stays readable.
 */
export function MermaidDiagram({ source, loading }: Props) {
  const asCode = (
    <pre>
      <code>{source}</code>
    </pre>
  )
  return (
    <ErrorBoundary fallback={() => asCode}>
      <Suspense fallback={<Skeleton height={160} label={loading} />}>
        <MermaidView source={source} />
      </Suspense>
    </ErrorBoundary>
  )
}
