// ECharts with only what the app uses (ADR 0015), so the rest of the
// library stays out of the bundle. Imported only by the lazily loaded
// chart (EChart.tsx); other modules import types from here, nothing else.
import {
  BarChart,
  type BarSeriesOption,
  BoxplotChart,
  type BoxplotSeriesOption,
  CustomChart,
  type CustomSeriesOption,
  HeatmapChart,
  type HeatmapSeriesOption,
  LineChart,
  type LineSeriesOption,
  ScatterChart,
  type ScatterSeriesOption,
} from 'echarts/charts'
import {
  GridComponent,
  type GridComponentOption,
  LegendComponent,
  type LegendComponentOption,
  MarkLineComponent,
  type MarkLineComponentOption,
  TooltipComponent,
  type TooltipComponentOption,
  VisualMapContinuousComponent,
  type VisualMapComponentOption,
} from 'echarts/components'
import { type ComposeOption, init, use as register } from 'echarts/core'
import type { XAXisComponentOption, YAXisComponentOption } from 'echarts'
import { CanvasRenderer } from 'echarts/renderers'

register([
  LineChart,
  ScatterChart,
  BarChart,
  BoxplotChart,
  HeatmapChart,
  CustomChart,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  CanvasRenderer,
])

export { init }

/** The series the app's charts can use. */
export type ChartSeriesOption =
  | LineSeriesOption
  | ScatterSeriesOption
  | BarSeriesOption
  | BoxplotSeriesOption
  | HeatmapSeriesOption
  | CustomSeriesOption

/** The options the app's charts can use. */
export type ChartOption = ComposeOption<
  | ChartSeriesOption
  | GridComponentOption
  | LegendComponentOption
  | MarkLineComponentOption
  | TooltipComponentOption
  | VisualMapComponentOption
>

export type {
  BarSeriesOption,
  BoxplotSeriesOption,
  CustomSeriesOption,
  HeatmapSeriesOption,
  LineSeriesOption,
  ScatterSeriesOption,
}

/** An axis that can be the x or the y axis. */
export type AxisOption = XAXisComponentOption & YAXisComponentOption
