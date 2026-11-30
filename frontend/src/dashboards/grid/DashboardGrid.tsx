import { lazy, type ReactNode, Suspense } from 'react'
import { ErrorBoundary } from '../../pages/ErrorBoundary'
import { breakpoints, Skeleton, useMediaQuery } from '../../ui'
import { compactLayouts, type Layout, readingOrder } from '../placement'
import './grid.css'

// react-grid-layout is loaded with the first dashboard, as its own chunk
// (ADR 0023, vite.config.ts).
const GridLayout = lazy(() =>
  import('./GridLayout').then((module) => ({ default: module.GridLayout })),
)

export type GridItem = { key: string; layout: Layout; content: ReactNode }

export type GridProps = {
  items: readonly GridItem[]
  /** Charts can be moved and resized. */
  editable: boolean
  /** The places of all charts after a move or resize, by key. */
  onLayout?: (layouts: Record<string, Layout>) => void
}

/**
 * Lays out the charts of a dashboard (ADR 0023): on a grid of 12 columns
 * where there is room, one below the other in reading order on narrow
 * screens. Dragging is the quick way; the fields of a placement do the
 * same with the keyboard.
 */
export function DashboardGrid(props: GridProps) {
  const wide = useMediaQuery(`(min-width: ${breakpoints.md}px)`)
  const stacked = (
    <div className="tr-dashboard-stack">
      {readingOrder(compactLayouts(props.items)).map((item) => (
        <div key={item.key} className="tr-dashboard-cell">
          {item.content}
        </div>
      ))}
    </div>
  )
  if (!wide) return stacked
  return (
    // Without the grid code (e.g. after a release replaced it), the charts
    // still show, one below the other.
    <ErrorBoundary fallback={() => stacked}>
      <Suspense fallback={<Skeleton height={240} />}>
        {/* Compacted as the grid draws them, so that the DOM and tab order
            follow what is seen also for layouts with holes (from the API). */}
        <GridLayout
          {...props}
          items={props.editable ? props.items : compactLayouts(props.items)}
        />
      </Suspense>
    </ErrorBoundary>
  )
}
