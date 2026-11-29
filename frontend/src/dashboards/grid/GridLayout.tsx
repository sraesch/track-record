// The only module that imports react-grid-layout (ADR 0023). It is loaded
// lazily with the first dashboard (DashboardGrid.tsx), as its own chunk.
import ReactGridLayout, {
  type Layout as GridItems,
  useContainerWidth,
  verticalCompactor,
} from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import { gridColumns, type Layout, maxHeight, readingOrder } from '../placement'
import type { GridProps } from './DashboardGrid'

/** Height of a grid row and the gap between cells, in pixels. */
export const rowHeight = 80
const gap = 16

function layoutsOf(items: GridItems): Record<string, Layout> {
  return Object.fromEntries(
    items.map((item) => [item.i, { x: item.x, y: item.y, w: item.w, h: item.h }]),
  )
}

/**
 * The charts of a dashboard on a grid of 12 columns. While editing, a chart
 * is moved by the handle in its header and resized at its lower right
 * corner; the new places go to `onLayout` when the move ends.
 */
export function GridLayout({ items, editable, onLayout }: GridProps) {
  const { width, containerRef, mounted } = useContainerWidth()
  // Resizing stops at the height the fields allow; a taller chart saved
  // through the API keeps its height.
  const layout = items.map(({ key, layout }) => ({
    i: key,
    ...layout,
    maxH: Math.max(maxHeight, layout.h),
  }))
  const done = (next: GridItems) => onLayout?.(layoutsOf(next))
  return (
    <div ref={containerRef} className="tr-dashboard-grid">
      {mounted && (
        <ReactGridLayout
          width={width}
          layout={layout}
          gridConfig={{
            cols: gridColumns,
            rowHeight,
            margin: [gap, gap],
            containerPadding: [0, 0],
          }}
          dragConfig={{
            enabled: editable,
            handle: '.tr-dashboard-handle',
            cancel: 'button, a, input',
          }}
          resizeConfig={{ enabled: editable, handles: ['se'] }}
          compactor={verticalCompactor}
          onDragStop={done}
          onResizeStop={done}
        >
          {/* In reading order, so the tab order follows what is seen. */}
          {readingOrder(items).map((item) => (
            <div key={item.key} className="tr-dashboard-cell">
              {item.content}
            </div>
          ))}
        </ReactGridLayout>
      )}
    </div>
  )
}
