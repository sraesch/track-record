import { readingOrder } from '../dashboards/placement'
import type { GridProps } from '../dashboards/grid/DashboardGrid'

// Stands in for react-grid-layout in tests (setup.ts): jsdom does not lay
// out, so the grid cannot be measured or dragged. Shows the charts in
// reading order with their place; moving them is tested through the fields
// of a placement and on the pure functions of placement.ts.
export function GridLayout({ items }: GridProps) {
  return (
    <div data-testid="dashboard-grid">
      {readingOrder(items).map((item) => (
        <div
          key={item.key}
          data-testid="grid-cell"
          data-layout={`${item.layout.x},${item.layout.y},${item.layout.w},${item.layout.h}`}
        >
          {item.content}
        </div>
      ))}
    </div>
  )
}
