import type { EChartProps } from '../charts/EChart'
import { attachmentSeriesId } from '../charts/attachments/markers'

// Stands in for the ECharts chart in tests (setup.ts): jsdom has no canvas.
// Lists the chart's lines with their number of points, so tests can see
// what would be drawn. How lines look is tested on the option builders.
// The markers of attachments are buttons that send the mouse events the
// chart would send: `marker <attachment id>`.
export function EChart({ option, onEvents }: EChartProps) {
  const series = [option.series ?? []].flat()
  const markers = series
    .filter((s) => s.id === attachmentSeriesId)
    .flatMap((s) => (Array.isArray(s.data) ? s.data : []))
  return (
    <>
      <ul data-testid="chart">
        {series.map((line, i) => (
          <li key={i}>
            {`${String(line.name)}: ${Array.isArray(line.data) ? line.data.length : 0} points`}
          </li>
        ))}
      </ul>
      {markers.map((data, dataIndex) => {
        const event = {
          seriesId: attachmentSeriesId,
          dataIndex,
          data,
          event: { offsetX: 10, offsetY: 20 },
        }
        const id = (data as { name: string }).name
        return (
          <button
            key={`${id}:${dataIndex}`}
            type="button"
            onClick={() => onEvents?.click?.(event)}
            onMouseEnter={() => onEvents?.mouseover?.(event)}
            onMouseLeave={() => onEvents?.mouseout?.(event)}
          >
            {`marker ${id}`}
          </button>
        )
      })}
    </>
  )
}
