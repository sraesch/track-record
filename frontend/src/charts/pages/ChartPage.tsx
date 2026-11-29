import {
  ArrowLeft,
  Copy,
  Download,
  History,
  Pencil,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router'
import { isNotFound } from '../../api/client'
import { EmptyState } from '../../pages/EmptyState'
import { ErrorAlert } from '../../pages/ErrorAlert'
import { Facts } from '../../pages/Facts'
import { PageHeader } from '../../pages/PageHeader'
import { Section } from '../../pages/Section'
import { Time } from '../../pages/Time'
import { Button, LinkButton, ProgressBar, Stack } from '../../ui'
import { HistoryDialog } from '../history/HistoryDialog'
import { ChartRunView } from '../run/ChartRunView'
import { useUrlValues } from '../variables/useUrlValues'
import { VariableForm } from '../variables/VariableForm'
import { missingValues, variablesOf } from '../variables/variables'
import { DeleteChartDialog } from './ChartDialogs'
import { useSpecDialog } from './useSpecDialog'
import { ExportDialog } from './ExportDialog'
import { dashboardHref } from '../../dashboards/paths'
import { builtinTitle } from '../../dashboards/builtin'
import {
  type BuiltinName,
  type ChartKey,
  isSaved,
  keyOf,
  parseKey,
} from './chartModel'
import { chartsPath } from './paths'
import {
  type Chart,
  useChart,
  useChartRevisions,
  useRestoreChart,
} from './queries'
import './chartPages.css'

/**
 * One chart (FR-21: /charts/:id) with the values of its variables in the
 * URL (`?v.<name>=`), so a link shows the same view. It always shows the
 * current definition. While it runs, the page shows how far it is
 * (NFR-7). A built-in chart has a page of its own (`/trends`).
 */
export function ChartPage() {
  const { t } = useTranslation()
  const { search } = useLocation()
  const key = parseKey(useParams().chartId)
  if (typeof key === 'string') return <Navigate to={`/${key}${search}`} replace />

  const back = (
    <LinkButton
      to={chartsPath}
      variant="ghost"
      size="sm"
      icon={ArrowLeft}
      className="tr-chart-back"
    >
      {t('chartPages.back')}
    </LinkButton>
  )
  return <LoadedChart chartKey={key} back={back} />
}

/**
 * A built-in chart (FR-27) on its own page (`/trends`, `/compare`,
 * `/series`), with the values of its variables in the URL. It cannot be
 * changed; a duplicate is an own chart.
 */
export function BuiltinChartPage({ name }: { name: BuiltinName }) {
  return <LoadedChart chartKey={name} />
}

/** Loads a chart and shows it, or why it cannot. */
function LoadedChart({
  chartKey,
  back,
}: {
  chartKey: ChartKey | undefined
  back?: React.ReactNode
}) {
  const { t } = useTranslation()
  const chart = useChart(chartKey)
  const title =
    typeof chartKey === 'string'
      ? builtinTitle(t, chartKey)
      : t('chartPages.titleLoading')

  if (chartKey === undefined || !chart.data) {
    return (
      <>
        <PageHeader title={title} before={back} />
        {chartKey !== undefined && chart.isPending ? (
          <ProgressBar />
        ) : chartKey === undefined || isNotFound(chart.error) ? (
          <EmptyState>{t('chartPages.notFound')}</EmptyState>
        ) : (
          <ErrorAlert
            message={t('chartPages.loadOneFailed', {
              message: chart.error?.message ?? '',
            })}
            onRetry={() => chart.refetch()}
          />
        )}
      </>
    )
  }
  return (
    <ChartDetail
      chart={chart.data}
      back={back}
      notice={
        chart.isError && (
          <ErrorAlert
            message={t('chartPages.refreshFailed', { message: chart.error.message })}
            onRetry={() => chart.refetch()}
          />
        )
      }
    />
  )
}

type Dialog = 'history' | 'export' | 'delete'

function ChartDetail({
  chart,
  back,
  notice,
}: {
  chart: Chart
  back?: React.ReactNode
  /** Shown first below the header, e.g. that refreshing failed. */
  notice?: React.ReactNode
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // Only a saved chart can be changed and has a history.
  const saved = isSaved(chart) ? chart : undefined
  const key = keyOf(chart)
  const title =
    typeof key === 'string' ? builtinTitle(t, key) : chart.title
  const description =
    typeof key === 'string'
      ? t(`pages.${key}.description`)
      : chart.description || undefined
  const variables = useMemo(() => variablesOf(chart.spec), [chart.spec])
  const { values, invalid } = useUrlValues(variables)
  const invalidNames = useMemo(() => Object.keys(invalid), [invalid])
  const spec = useSpecDialog()
  const [dialog, setDialog] = useState<Dialog>()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const revisions = useChartRevisions(
    saved?.id ?? 0,
    saved !== undefined && dialog === 'history',
  )
  const restore = useRestoreChart()
  const canRun =
    chart.valid &&
    invalidNames.length === 0 &&
    missingValues(variables, values).length === 0

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        before={back}
        actions={
          <Stack row gap={1} wrap>
            {saved && (
              <Button
                icon={Pencil}
                onClick={() => spec.open({ kind: 'edit', chart: saved })}
              >
                {t('chartPages.edit')}
              </Button>
            )}
            <Button
              icon={Copy}
              onClick={() =>
                spec.open({
                  kind: 'duplicate',
                  chart: { ...chart, title, description: description ?? '' },
                })
              }
            >
              {t('chartPages.duplicate')}
            </Button>
            {saved && (
              <Button icon={History} onClick={() => setDialog('history')}>
                {t('history.action')}
              </Button>
            )}
            <Button
              icon={Download}
              disabled={!canRun}
              onClick={() => setDialog('export')}
            >
              {t('chartPages.export.action')}
            </Button>
            {saved && (
              <Button
                icon={Trash2}
                variant="ghost"
                onClick={() => {
                  setDialog('delete')
                  setDeleteOpen(true)
                }}
              >
                {t('common.delete')}
              </Button>
            )}
          </Stack>
        }
      />

      <Stack gap={4}>
        {notice}
        <Facts
          items={[
            ...(saved
              ? [
                  {
                    label: t('chartPages.columns.revision'),
                    value: saved.revision,
                  },
                  {
                    label: t('chartPages.columns.updated'),
                    value: <Time iso={saved.updated_at ?? ''} />,
                  },
                ]
              : [{ label: t('chartPages.kind'), value: t('chartPages.builtin') }]),
            {
              label: t('chartPages.dashboards'),
              value:
                chart.dashboards.length === 0 ? (
                  <span className="ui-secondary">{t('chartPages.noDashboards')}</span>
                ) : (
                  <span className="tr-chart-dashboards">
                    {chart.dashboards.map((d) => (
                      <Link key={d.id} className="ui-link" to={dashboardHref(d.id)}>
                        {d.title}
                      </Link>
                    ))}
                  </span>
                ),
            },
          ]}
        />

        {variables.length > 0 && (
          <Section title={t('variables.title')}>
            <VariableForm
              variables={variables}
              label={t('variables.label', { title })}
            />
          </Section>
        )}

        <Section title={t('chartPages.result')}>
          <ChartRunView chart={chart} values={values} invalid={invalidNames} />
        </Section>
      </Stack>

      {spec.dialog}
      <ExportDialog
        chartId={key}
        title={title}
        values={values}
        open={dialog === 'export'}
        onClose={() => setDialog(undefined)}
      />
      {saved && (
        <HistoryDialog
          open={dialog === 'history'}
          name={saved.title}
          current={saved.revision}
          revisions={revisions}
          content={(revision) => (
            <pre className="ui-pre">{JSON.stringify(revision.spec, null, 2)}</pre>
          )}
          restore={restore}
          onRestore={(revision, onDone) =>
            restore.mutate(
              { id: saved.id, revision, basedOn: saved.revision },
              { onSuccess: onDone },
            )
          }
          onClose={() => setDialog(undefined)}
        />
      )}
      {saved && dialog === 'delete' && (
        <DeleteChartDialog
          chart={saved}
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          onExited={() => setDialog(undefined)}
          onDeleted={() => navigate(chartsPath, { replace: true })}
        />
      )}
    </>
  )
}
