import { useEffect, useRef } from 'react'
import { type ChartOption, init } from './echarts'

/** What ECharts passes to a handler of a mouse event on an element. */
export type ChartElementEvent = {
  seriesId?: string
  dataIndex: number
  /** The data item, e.g. `{ value, name }`. */
  data: unknown
  /** The mouse event; `offsetX` and `offsetY` are within the chart. */
  event?: { offsetX: number; offsetY: number }
}

/** Mouse events on the elements of a chart (points, markers). */
export type ChartEvents = Partial<
  Record<'click' | 'mouseover' | 'mouseout', (event: ChartElementEvent) => void>
>

export type EChartProps = {
  option: ChartOption
  /** Height in pixels; the chart takes the width of its container. */
  height: number
  /** Handlers of mouse events on the chart's elements. */
  onEvents?: ChartEvents
}

const eventNames = ['click', 'mouseover', 'mouseout'] as const

/**
 * An ECharts chart on a canvas (ADR 0015): created on mount, updated with
 * every new option, resized with its container, disposed on unmount.
 * Loaded lazily through `Chart`; use that instead.
 */
export function EChart({ option, height, onEvents }: EChartProps) {
  const container = useRef<HTMLDivElement>(null)
  const chart = useRef<ReturnType<typeof init>>(null)
  // The latest handlers, so that new ones need no new binding.
  const handlers = useRef(onEvents)
  useEffect(() => {
    handlers.current = onEvents
  }, [onEvents])

  useEffect(() => {
    const element = container.current
    if (!element) return
    const instance = init(element, null, { renderer: 'canvas' })
    chart.current = instance
    for (const name of eventNames) {
      instance.on(name, (params) =>
        handlers.current?.[name]?.(params as unknown as ChartElementEvent),
      )
    }
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(element)
    return () => {
      observer.disconnect()
      instance.dispose()
      chart.current = null
    }
  }, [])

  // Runs after the effect above, also when both run on mount.
  useEffect(() => {
    // Replace, don't merge: lines that are gone must disappear.
    chart.current?.setOption(withTooltipClass(option), { notMerge: true })
  }, [option])

  return (
    // A canvas means nothing to a screen reader; `Chart` describes it.
    <div ref={container} aria-hidden style={{ width: '100%', height }} />
  )
}

/**
 * The tooltip with a class, so that the page can hide it: while the card
 * of an attachment's marker is open (`attachments.css`).
 */
function withTooltipClass(option: ChartOption): ChartOption {
  const { tooltip } = option
  if (!tooltip || Array.isArray(tooltip)) return option
  return { ...option, tooltip: { ...tooltip, className: 'tr-chart-tooltip' } }
}
