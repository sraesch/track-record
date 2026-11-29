import type { UseQueryResult } from '@tanstack/react-query'
import { GripVertical } from 'lucide-react'
import { type ReactNode, type Ref, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { isNotFound } from '../api/client'
import { keyOf } from '../charts/pages/chartModel'
import { chartHref } from '../charts/pages/paths'
import type { Chart } from '../charts/pages/queries'
import { ChartRunView } from '../charts/run/ChartRunView'
import {
  type Values,
  valuesQuery,
  variablesOf,
} from '../charts/variables/variables'
import { Alert, Skeleton } from '../ui'
import { builtinTitle } from './builtin'
import {
  type DashboardVariable,
  type Placement,
  placementValues,
} from './placement'

type Props = {
  placement: Placement
  /** The chart it places, saved or built-in; none for an unknown name. */
  chart: UseQueryResult<Chart> | undefined
  dashboardVariables: readonly DashboardVariable[]
  dashboardValues: Values
  invalidValues: readonly string[]
}

/**
 * A chart on a dashboard: its title, which links to the chart with the
 * values it gets here, and its result (ADR 0022).
 */
export function PlacementCard({
  placement,
  chart,
  dashboardVariables,
  dashboardValues,
  invalidValues,
}: Props) {
  const { t } = useTranslation()
  const data = chart?.data
  const variables = useMemo(
    () => (data ? variablesOf(data.spec) : []),
    [data],
  )
  const { values, invalid, unset, absent } = useMemo(
    () =>
      placementValues(
        placement,
        variables,
        dashboardVariables,
        dashboardValues,
        invalidValues,
      ),
    [placement, variables, dashboardVariables, dashboardValues, invalidValues],
  )

  const [body, chartHeight] = useFillHeight()

  const placed = placement.chart
  const fallbackTitle =
    'builtin' in placed
      ? builtinTitle(t, placed.builtin)
      : t('dashboards.chartNumber', { id: placed.id })
  const id = 'id' in placed ? placed.id : placed.builtin
  if (chart?.isPending) {
    return (
      <Card title={fallbackTitle}>
        <Skeleton height={160} label={t('common.loading')} />
      </Card>
    )
  }
  if (!chart || !data) {
    return (
      <Card title={fallbackTitle}>
        <Alert tone="warning">
          {!chart || isNotFound(chart.error)
            ? t('dashboards.chartGone', { id })
            : t('dashboards.chartFailed', {
                message: chart.error?.message ?? '',
              })}
        </Alert>
      </Card>
    )
  }
  return (
    <Card
      bodyRef={body}
      title={
        <Link
          className="ui-link"
          to={chartHref(keyOf(data), valuesQuery(variables, values))}
        >
          {'builtin' in placed ? fallbackTitle : data.title}
        </Link>
      }
    >
      <ChartRunView
        chart={data}
        values={values}
        invalid={invalid}
        height={chartHeight}
        dashboard={{ unset, absent }}
      />
    </Card>
  )
}

/** Room left in the body for notes under a chart (one line of text). */
const notesHeight = 28
/** A chart is never drawn smaller than this; the card scrolls instead. */
const minChartHeight = 160

/**
 * A ref for the body of a card and the height a single chart gets in it,
 * following the size of its cell on the grid (ADR 0023). Undefined where
 * the card has no cell of its own size (stacked on a narrow screen, where
 * it grows with its content) or nothing can be measured (tests): the
 * chart's own height applies.
 */
function useFillHeight(): [Ref<HTMLDivElement>, number | undefined] {
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  const [height, setHeight] = useState<number>()
  useEffect(() => {
    if (
      !node ||
      typeof ResizeObserver === 'undefined' ||
      !node.closest('.react-grid-item')
    ) {
      return
    }
    const measure = () => {
      const style = getComputedStyle(node)
      const inner =
        node.clientHeight -
        parseFloat(style.paddingTop) -
        parseFloat(style.paddingBottom)
      setHeight(Math.max(minChartHeight, Math.floor(inner - notesHeight)))
    }
    // The observer reports the size once right away, then every change.
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])
  return [setNode, height]
}

type CardProps = {
  title: ReactNode
  /** The body, e.g. to measure the room a chart has. */
  bodyRef?: Ref<HTMLDivElement>
  children?: ReactNode
  /** Controls next to the title, e.g. while the dashboard is edited. */
  actions?: ReactNode
  /** While editing: the title is the handle that moves the chart. */
  handle?: boolean
  selected?: boolean
  /** Level of the title: 3 inside a section of the editor. */
  level?: 2 | 3
}

/** The frame of a chart on a dashboard. */
export function Card({
  title,
  children,
  actions,
  handle,
  selected,
  bodyRef,
  level = 2,
}: CardProps) {
  const Heading = level === 3 ? 'h3' : 'h2'
  return (
    <article
      className="g-panel tr-dashboard-card"
      data-selected={selected || undefined}
    >
      <header
        className={`g-panel-head tr-dashboard-card-head${handle ? ' tr-dashboard-handle' : ''}`}
      >
        {handle && <GripVertical size={14} aria-hidden className="ui-muted" />}
        <Heading className="g-panel-title ui-grow">{title}</Heading>
        {actions}
      </header>
      {children && (
        <div ref={bodyRef} className="tr-dashboard-card-body">
          {children}
        </div>
      )}
    </article>
  )
}
