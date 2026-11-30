import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../pages/EmptyState'
import { Time } from '../../pages/Time'
import type { Annotation } from '../run/stream'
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
  /** For a line that shows them: the annotations it covers (FR-18). */
  annotations?: readonly Annotation[]
}

/**
 * The result of a chart run as its visualization shows it (ADR 0022,
 * FR-24): one chart per panel, a table or single values.
 */
export function ChartView({ viz, tree, height: fill, annotations }: Props) {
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
      return (
        <>
          <Panels
            viz={viz}
            tree={tree}
            height={fill}
            annotations={annotations}
          />
          {viz.type === 'line' && annotations && annotations.length > 0 && (
            <AnnotationList annotations={annotations} />
          )}
        </>
      )
  }
}

/**
 * The annotations a line covers (FR-18): of its runs, its test cases and
 * its time range. Runs and times are marked on the line as well.
 */
function AnnotationList({
  annotations,
}: {
  annotations: readonly Annotation[]
}) {
  const { t } = useTranslation()
  return (
    <section className="tr-charts-annotations" aria-label={t('charts.annotations.title')}>
      <h3 className="title-3 ui-heading">{t('charts.annotations.title')}</h3>
      <ul>
        {annotations.map((a) => (
          <li key={a.id} className="tr-charts-annotation">
            <span className="ui-secondary">
              <Time iso={a.occurred_at ?? a.created_at} />
              {' · '}
              {a.run_id
                ? t('charts.annotations.run')
                : a.test_case_id !== null && a.test_case_id !== undefined
                  ? t('charts.annotations.testCase')
                  : t('charts.annotations.time')}
            </span>{' '}
            <span className="tr-charts-annotation-body">{a.body}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Panels({
  viz,
  tree,
  height: fill,
  annotations,
}: {
  viz: Drawn
  tree: ChartTree
  height?: number
  annotations?: readonly Annotation[]
}) {
  const { t } = useTranslation()
  const colors = useChartColors()
  const charts = useMemo(
    () => buildCharts(viz, tree, { colors, t, annotations }),
    [viz, tree, colors, t, annotations],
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
