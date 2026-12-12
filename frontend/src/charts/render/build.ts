// From the result of a run to the options of its charts: panels and colors
// from the group levels, axes from the roles, then the option of each
// panel by the type of the visualization (ADR 0022, ADR 0015).
import type { ChartOption } from '../echarts'
import { type AxisInfo, type Skipped, axisInfo, placed } from './axes'
import { barOption } from './bar'
import { boxOption, frameBox } from './box'
import { type ChartFrame, type ChartTree, framesOf } from './data'
import { colorRange, heatmapOption } from './heatmap'
import { attachmentSeriesId } from '../attachments/markers'
import type { RenderContext } from './labels'
import { type Panel, layoutPanels } from './layout'
import { type PanelOption, lineOption } from './line'
import { scatterOption } from './scatter'
import { type Visualization, isLog } from './spec'

/** The visualizations drawn by ECharts; table and value are components. */
export type Drawn = Exclude<Visualization, { type: 'table' | 'value' }>

/** One panel ready to draw. */
export type PanelChart = {
  id: string
  /** The key of the panel's group; empty without panels. */
  title: string
  option: ChartOption
  /**
   * Points the chart could not draw, said below it: without a value
   * (FR-12a), without a place on an axis, off a log scale.
   */
  skipped: Skipped
  /** What the chart shows, for screen readers. */
  label: string
}

/** The charts of a result: one per panel, in order. */
export function buildCharts(
  viz: Drawn,
  tree: ChartTree,
  ctx: RenderContext,
): PanelChart[] {
  const { t } = ctx
  const panels = layoutPanels(tree, viz.levels, ctx)
  const frames = framesOf(tree)
  const shared = panels.length > 1
  /**
   * The axis of `role`, which names `name`, a column or an attribute;
   * `also` are the columns of bands and error bars drawn on it, `where`
   * the points drawn (see `axisInfo`).
   */
  const axis = (
    role: string,
    name: string,
    opts: {
      category?: boolean
      also?: string[]
      alsoNeedsValue?: boolean
      where?: (frame: ChartFrame, i: number) => boolean
    } = {},
  ): AxisInfo =>
    axisInfo(frames, name, { log: isLog(viz, role), shared, ...opts, t })
  /** `low` and `high`, where both are set: bands and error bars. */
  const bounds = (v: { low?: string; high?: string }) =>
    v.low && v.high ? [v.low, v.high] : []

  let build: (panel: Panel) => PanelOption
  let label: string
  switch (viz.type) {
    case 'line': {
      const x = axis('x', viz.x)
      const axes = {
        x,
        y: axis('y', viz.y, { also: bounds(viz), where: placed(x, viz.x) }),
      }
      build = (p) => lineOption(p, viz, axes, ctx)
      label = t('charts.label.line', { y: axes.y.name, x: axes.x.name })
      break
    }
    case 'scatter': {
      // A point is drawn where both x and y have a place: placing does
      // not depend on the range, so the first x tells which y count.
      const y = axis('y', viz.y, { where: placed(axis('x', viz.x), viz.x) })
      const axes = { x: axis('x', viz.x, { where: placed(y, viz.y) }), y }
      build = (p) => scatterOption(p, viz, axes, ctx)
      label = t('charts.label.scatter', { y: axes.y.name, x: axes.x.name })
      break
    }
    case 'bar': {
      const category = axis('category', viz.category, { category: true })
      const axes = {
        category,
        value: axis('value', viz.value, {
          also: bounds(viz),
          alsoNeedsValue: true,
          where: placed(category, viz.category),
        }),
      }
      build = (p) => barOption(p, viz, axes, ctx)
      label = t('charts.label.bar', {
        value: axes.value.name,
        category: axes.category.name,
      })
      break
    }
    case 'box': {
      const category = axis('category', viz.category, { category: true })
      const log = isLog(viz, 'value')
      const shown = new Set(
        frames.filter((f) => frameBox(f, viz, category, log).shown),
      )
      const axes = {
        category,
        value: axis('value', viz.value, { where: (f) => shown.has(f) }),
      }
      build = (p) => boxOption(p, viz, axes, ctx)
      label = t('charts.label.box', {
        value: axes.value.name,
        category: axes.category.name,
      })
      break
    }
    case 'heatmap': {
      const axes = {
        x: axis('x', viz.x, { category: true }),
        y: axis('y', viz.y, { category: true }),
        value: axis('value', viz.value),
      }
      const range = colorRange(panels, viz, axes)
      build = (p) => heatmapOption(p, viz, axes, range, ctx)
      label = t('charts.label.heatmap', {
        value: axes.value.name,
        x: axes.x.name,
        y: axes.y.name,
      })
      break
    }
  }
  return panels.map((panel) => {
    const { option, skipped } = build(panel)
    // The markers of attachments (ADR 0030), which only the eye sees.
    const layer = [option.series ?? []]
      .flat()
      .find((s) => s.id === attachmentSeriesId)
    const marked = Array.isArray(layer?.data) ? layer.data.length : 0
    const parts = [
      label,
      panel.title,
      t('charts.seriesCount', { count: panel.series.length }),
      marked > 0 && t('charts.attachments.marked', { count: marked }),
    ]
    return {
      id: panel.id,
      title: panel.title,
      option,
      skipped,
      label: parts.filter(Boolean).join(t('charts.labelSeparator')),
    }
  })
}
