import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../pages/EmptyState'
import { Chart } from '../Chart'
import { useChartColors } from '../colors'
import { buildCharts, type Drawn } from './build'
import { ChartTable } from './ChartTable'
import { type ChartTree, framesOf } from './data'
import type { Visualization } from './spec'
import { ValueTiles } from './ValueTiles'
import './render.css'

/** What the note under a chart says about points without a value. */
const noValueNote = {
  line: 'charts.noValueGaps',
  scatter: 'charts.noValueNotDrawn',
  bar: 'charts.noValueNotDrawn',
  box: 'charts.noValueNotDrawn',
  heatmap: 'charts.noValueCells',
} as const

/** Height of a chart alone, and of each of several panels. */
const height = { one: 320, many: 240 }

type Props = {
  /** The visualization of the spec that ran, with its variables bound. */
  viz: Visualization
  /** The tree of the run's result. */
  tree: ChartTree
  /**
   * Height of a chart alone, e.g. to fill a cell of a dashboard. Several
   * panels keep their own height.
   */
  height?: number
}

/**
 * The result of a chart run as its visualization shows it (ADR 0022,
 * FR-24): one chart per panel, a table or single values.
 */
export function ChartView({ viz, tree, height: fill }: Props) {
  const { t } = useTranslation()
  const empty = useMemo(() => framesOf(tree).length === 0, [tree])
  if (empty) return <EmptyState>{t('charts.empty')}</EmptyState>
  switch (viz.type) {
    case 'table':
      return (
        <ChartTable viz={viz} tree={tree} label={t('charts.label.table')} />
      )
    case 'value':
      return (
        <ValueTiles viz={viz} tree={tree} label={t('charts.label.value')} />
      )
    default:
      return <Panels viz={viz} tree={tree} height={fill} />
  }
}

function Panels({
  viz,
  tree,
  height: fill,
}: {
  viz: Drawn
  tree: ChartTree
  height?: number
}) {
  const { t } = useTranslation()
  const colors = useChartColors()
  const charts = useMemo(
    () => buildCharts(viz, tree, { colors, t }),
    [viz, tree, colors, t],
  )
  const many = charts.length > 1
  return (
    <div
      className={many ? 'tr-charts-panels tr-charts-panels-many' : 'tr-charts-panels'}
    >
      {charts.map((chart) => (
        <figure key={chart.id} className="tr-charts-panel">
          {chart.title && (
            <figcaption className="title-3">{chart.title}</figcaption>
          )}
          <Chart
            option={chart.option}
            height={many ? height.many : (fill ?? height.one)}
            label={chart.label}
          />
          {chart.skipped.noValue > 0 && (
            <p className="tr-charts-note">
              {t(noValueNote[viz.type], { count: chart.skipped.noValue })}
            </p>
          )}
          {chart.skipped.missing > 0 && (
            <p className="tr-charts-note">
              {t('charts.missing', { count: chart.skipped.missing })}
            </p>
          )}
          {chart.skipped.offScale > 0 && (
            <p className="tr-charts-note">
              {t('charts.offScale', { count: chart.skipped.offScale })}
            </p>
          )}
          {chart.skipped.offScaleBox > 0 && (
            <p className="tr-charts-note">
              {t('charts.offScaleBox', { count: chart.skipped.offScaleBox })}
            </p>
          )}
          {chart.skipped.offScaleRange > 0 && viz.type === 'line' && (
            <p className="tr-charts-note">
              {t('charts.offScaleBand', { count: chart.skipped.offScaleRange })}
            </p>
          )}
          {chart.skipped.offScaleRange > 0 && viz.type === 'bar' && (
            <p className="tr-charts-note">
              {t('charts.offScaleErrorBar', {
                count: chart.skipped.offScaleRange,
              })}
            </p>
          )}
        </figure>
      ))}
    </div>
  )
}
