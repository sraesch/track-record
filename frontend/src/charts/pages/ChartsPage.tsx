import { Copy, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { EmptyState } from '../../pages/EmptyState'
import { ErrorAlert } from '../../pages/ErrorAlert'
import { PageHeader } from '../../pages/PageHeader'
import { SearchField } from '../../pages/SearchField'
import { Time } from '../../pages/Time'
import {
  Alert,
  Button,
  Chip,
  IconButton,
  ProgressBar,
  Table,
  VisuallyHidden,
} from '../../ui'
import { builtinTitle } from '../../dashboards/builtin'
import { DeleteChartDialog } from './ChartDialogs'
import { useSpecDialog } from './useSpecDialog'
import { type Saved, isSaved, knownKey, matchesSearch } from './chartModel'
import { chartHref } from './paths'
import { type ChartSummary, useCharts } from './queries'
import './chartPages.css'

/**
 * The charts: the built-in ones (FR-27) first, then the saved ones
 * (FR-26), shared by everyone with access. A chart is created, duplicated
 * and deleted here and shown on its own page; a built-in one can only be
 * duplicated. The search is in the URL (FR-21).
 */
export function ChartsPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.get('q') ?? ''
  const charts = useCharts()
  const shown = useMemo(
    () =>
      (charts.data ?? [])
        .flatMap((chart) => {
          const key = knownKey(chart)
          // A built-in chart of a newer server has no page here yet.
          if (key === undefined) return []
          // Built-in charts are named in the language of the app.
          return [
            typeof key === 'string'
              ? {
                  chart,
                  key,
                  title: builtinTitle(t, key),
                  description: t(`pages.${key}.description`),
                }
              : { chart, key, title: chart.title, description: chart.description },
          ]
        })
        .filter((row) => matchesSearch(row, search)),
    [charts.data, search, t],
  )
  const spec = useSpecDialog()
  const [deleting, setDeleting] = useState<{
    chart: Saved<ChartSummary>
    open: boolean
  }>()

  return (
    <>
      <PageHeader
        title={t('nav.items.charts')}
        description={t('pages.charts.description')}
        actions={
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => spec.open({ kind: 'create' })}
          >
            {t('chartPages.create')}
          </Button>
        }
      />
      <div className="tr-chart-list-toolbar">
        <SearchField
          label={t('chartPages.search')}
          value={search}
          onChange={(q) =>
            setSearchParams(q ? { q } : {}, { replace: true })
          }
        />
      </div>
      <div className="tr-chart-list-progress">
        {charts.isFetching && <ProgressBar />}
      </div>
      {spec.loadError && <Alert tone="error">{spec.loadError.message}</Alert>}

      {charts.isError && !charts.data ? (
        <ErrorAlert
          message={t('chartPages.loadFailed', { message: charts.error.message })}
          onRetry={() => charts.refetch()}
        />
      ) : !charts.data ? null : shown.length === 0 ? (
        <EmptyState>
          {charts.data.length === 0
            ? t('chartPages.empty')
            : t('chartPages.noMatch')}
        </EmptyState>
      ) : (
        <>
          <Table framed aria-label={t('nav.items.charts')}>
            <thead>
              <tr>
                <th>{t('chartPages.columns.title')}</th>
                <th>{t('chartPages.columns.description')}</th>
                <th className="g-r">{t('chartPages.columns.revision')}</th>
                <th>{t('chartPages.columns.updated')}</th>
                <th className="g-r">
                  <VisuallyHidden>{t('chartPages.columns.actions')}</VisuallyHidden>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ chart, key, title, description }) => (
                <tr key={key}>
                  <td className="ui-wrap-cell">
                    <Link className="ui-link" to={chartHref(key)}>
                      {title}
                    </Link>
                    {typeof key === 'string' && (
                      <>
                        {' '}
                        <Chip tone="info">{t('chartPages.builtin')}</Chip>
                      </>
                    )}
                  </td>
                  <td className="ui-wrap-cell ui-secondary">{description}</td>
                  <td className="g-r">{chart.revision}</td>
                  <td>{chart.updated_at && <Time iso={chart.updated_at} />}</td>
                  <td className="g-r ui-nowrap">
                    <IconButton
                      size="sm"
                      icon={Copy}
                      label={t('chartPages.duplicateNamed', { title })}
                      tooltip={t('chartPages.duplicate')}
                      loading={spec.loading === key}
                      disabled={spec.loading !== undefined}
                      onClick={() => spec.duplicate(key)}
                    />
                    {isSaved(chart) && (
                      <IconButton
                        size="sm"
                        icon={Trash2}
                        label={t('chartPages.deleteNamed', { title })}
                        tooltip={t('common.delete')}
                        onClick={() => setDeleting({ chart, open: true })}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="ui-text ui-secondary tr-chart-list-count">
            {t('chartPages.count', { count: shown.length })}
          </p>
        </>
      )}

      {spec.dialog}
      {deleting && (
        <DeleteChartDialog
          chart={deleting.chart}
          open={deleting.open}
          onClose={() => setDeleting({ ...deleting, open: false })}
          onExited={() => setDeleting(undefined)}
        />
      )}
    </>
  )
}
