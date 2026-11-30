import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useParams, useSearchParams } from 'react-router'
import { isNotFound } from '../../api/client'
import { builtinTitle } from '../../dashboards/builtin'
import { EmptyState } from '../../pages/EmptyState'
import { ErrorAlert } from '../../pages/ErrorAlert'
import { PageHeader } from '../../pages/PageHeader'
import { Alert, ProgressBar } from '../../ui'
import { type ChartKey, isSaved, parseKey, type Saved } from '../pages/chartModel'
import { chartHref, chartsPath } from '../pages/paths'
import { type Chart, useChart } from '../pages/queries'
import { ChartEditor } from './ChartEditor'
import { toEditorSpec } from './model/graph'
import { type EditorSpec, emptySpec } from './model/types'

/**
 * A new chart in the editor (FR-23, `/charts/new`): from an empty graph,
 * or a copy of another chart (`?from=<id or built-in name>`). A graph that
 * is not saved has no URL of its own (FR-21).
 */
export function NewChartPage() {
  const [params] = useSearchParams()
  const from = params.get('from')
  if (from === null) {
    return (
      <ChartEditor
        initial={{ title: '', description: '', spec: emptySpec() }}
        back={chartsPath}
      />
    )
  }
  return <Loaded chartKey={parseKey(from)} mode="duplicate" />
}

/** A saved chart in the editor (`/charts/:id/edit`). */
export function EditChartPage() {
  const key = parseKey(useParams().chartId)
  // A built-in chart cannot be changed; its page offers a duplicate.
  if (typeof key === 'string') return <Navigate to={chartHref(key)} replace />
  return <Loaded chartKey={key} mode="edit" />
}

function Loaded({
  chartKey,
  mode,
}: {
  chartKey: ChartKey | undefined
  mode: 'edit' | 'duplicate'
}) {
  const { t } = useTranslation()
  const chart = useChart(chartKey)
  const header = (
    <PageHeader title={mode === 'edit' ? t('chartPages.titleLoading') : t('chartEditor.newTitle')} />
  )
  if (chartKey === undefined || !chart.data) {
    return (
      <>
        {header}
        {chartKey !== undefined && chart.isPending ? (
          <ProgressBar />
        ) : chartKey === undefined || isNotFound(chart.error) ? (
          <EmptyState>{t('chartPages.notFound')}</EmptyState>
        ) : (
          <ErrorAlert
            message={t('chartPages.loadOneFailed', { message: chart.error?.message ?? '' })}
            onRetry={() => chart.refetch()}
          />
        )}
      </>
    )
  }
  const data = chart.data
  const spec = toEditorSpec(data.spec)
  if (!spec) {
    return (
      <>
        {header}
        <Alert tone="error">{t('chartEditor.notEditable')}</Alert>
      </>
    )
  }
  if (mode === 'edit') {
    if (!isSaved(data)) return <Navigate to={chartHref(chartKey)} replace />
    return <EditSnapshot key={data.id} chart={data} spec={spec} />
  }
  const { title, description } = named(data, chartKey, t)
  return (
    <DuplicateSnapshot
      key={String(chartKey)}
      title={t('chartPages.copyOf', { title })}
      description={description}
      spec={spec}
    />
  )
}

/** A copy starts from the chart as it was loaded; a refetch changes nothing. */
function DuplicateSnapshot(props: { title: string; description: string; spec: EditorSpec }) {
  const [initial] = useState(props)
  return <ChartEditor initial={initial} back={chartsPath} />
}

/**
 * The editor of the revision that was loaded first. A newer revision that
 * arrives while editing (e.g. after a `409 chart_changed`) does not replace
 * the work: the save stays based on the revision the edit started from.
 */
function EditSnapshot({ chart, spec }: { chart: Saved<Chart>; spec: EditorSpec }) {
  const [snapshot] = useState(() => ({
    chart,
    initial: { title: chart.title, description: chart.description, spec },
  }))
  return (
    <ChartEditor
      base={snapshot.chart}
      initial={snapshot.initial}
      back={chartHref(snapshot.chart.id)}
    />
  )
}

/** A built-in chart is named in the language of the app. */
function named(chart: Chart, key: ChartKey, t: TFunction): { title: string; description: string } {
  return typeof key === 'string'
    ? { title: builtinTitle(t, key), description: t(`pages.${key}.description`) }
    : { title: chart.title, description: chart.description }
}
