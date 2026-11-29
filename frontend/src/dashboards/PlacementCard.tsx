import type { UseQueryResult } from '@tanstack/react-query'
import { GripVertical } from 'lucide-react'
import { type ReactNode, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { isNotFound } from '../api/client'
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
  /** The saved chart it places; none for a built-in chart. */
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
  const { values, invalid } = useMemo(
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

  if ('builtin' in placement.chart) {
    return (
      <Card title={builtinTitle(t, placement.chart.builtin)}>
        <Alert tone="info" role="none">
          {t('dashboards.builtinLater')}
        </Alert>
      </Card>
    )
  }
  const id = placement.chart.id
  if (!chart || chart.isPending) {
    return (
      <Card title={t('dashboards.chartNumber', { id })}>
        <Skeleton height={160} label={t('common.loading')} />
      </Card>
    )
  }
  if (!data) {
    return (
      <Card title={t('dashboards.chartNumber', { id })}>
        <Alert tone="warning">
          {isNotFound(chart.error)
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
      title={
        <Link
          className="ui-link"
          to={chartHref(data.id, valuesQuery(variables, values))}
        >
          {data.title}
        </Link>
      }
    >
      <ChartRunView chart={data} values={values} invalid={invalid} />
    </Card>
  )
}

type CardProps = {
  title: ReactNode
  children?: ReactNode
  /** Controls next to the title, e.g. while the dashboard is edited. */
  actions?: ReactNode
  /** While editing: the title is the handle that moves the chart. */
  handle?: boolean
  selected?: boolean
}

/** The frame of a chart on a dashboard. */
export function Card({ title, children, actions, handle, selected }: CardProps) {
  return (
    <article
      className="g-panel tr-dashboard-card"
      data-selected={selected || undefined}
    >
      <header
        className={`g-panel-head tr-dashboard-card-head${handle ? ' tr-dashboard-handle' : ''}`}
      >
        {handle && <GripVertical size={14} aria-hidden className="ui-muted" />}
        <h2 className="g-panel-title ui-grow">{title}</h2>
        {actions}
      </header>
      {children && <div className="tr-dashboard-card-body">{children}</div>}
    </article>
  )
}
