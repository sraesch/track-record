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
import { Link, useNavigate, useParams } from 'react-router'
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
import { parseId } from './chartModel'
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
 * (NFR-7).
 */
export function ChartPage() {
  const { t } = useTranslation()
  const id = parseId(useParams().chartId)
  const chart = useChart(id)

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

  if (id === undefined || !chart.data) {
    return (
      <>
        <PageHeader title={t('chartPages.titleLoading')} before={back} />
        {id !== undefined && chart.isPending ? (
          <ProgressBar />
        ) : id === undefined || isNotFound(chart.error) ? (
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
  back: React.ReactNode
  /** Shown first below the header, e.g. that refreshing failed. */
  notice?: React.ReactNode
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const variables = useMemo(() => variablesOf(chart.spec), [chart.spec])
  const { values, invalid } = useUrlValues(variables)
  const invalidNames = useMemo(() => Object.keys(invalid), [invalid])
  const spec = useSpecDialog()
  const [dialog, setDialog] = useState<Dialog>()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const revisions = useChartRevisions(chart.id, dialog === 'history')
  const restore = useRestoreChart()
  const canRun =
    chart.valid &&
    invalidNames.length === 0 &&
    missingValues(variables, values).length === 0

  return (
    <>
      <PageHeader
        title={chart.title}
        description={chart.description || undefined}
        before={back}
        actions={
          <Stack row gap={1} wrap>
            <Button
              icon={Pencil}
              onClick={() => spec.open({ kind: 'edit', chart })}
            >
              {t('chartPages.edit')}
            </Button>
            <Button
              icon={Copy}
              onClick={() => spec.open({ kind: 'duplicate', chart })}
            >
              {t('chartPages.duplicate')}
            </Button>
            <Button icon={History} onClick={() => setDialog('history')}>
              {t('history.action')}
            </Button>
            <Button
              icon={Download}
              disabled={!canRun}
              onClick={() => setDialog('export')}
            >
              {t('chartPages.export.action')}
            </Button>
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
          </Stack>
        }
      />

      <Stack gap={4}>
        {notice}
        <Facts
          items={[
            { label: t('chartPages.columns.revision'), value: chart.revision },
            {
              label: t('chartPages.columns.updated'),
              value: <Time iso={chart.updated_at} />,
            },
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
              label={t('variables.label', { title: chart.title })}
            />
          </Section>
        )}

        <Section title={t('chartPages.result')}>
          <ChartRunView chart={chart} values={values} invalid={invalidNames} />
        </Section>
      </Stack>

      {spec.dialog}
      <ExportDialog
        chartId={chart.id}
        title={chart.title}
        values={values}
        open={dialog === 'export'}
        onClose={() => setDialog(undefined)}
      />
      <HistoryDialog
        open={dialog === 'history'}
        name={chart.title}
        current={chart.revision}
        revisions={revisions}
        content={(revision) => (
          <pre className="ui-pre">{JSON.stringify(revision.spec, null, 2)}</pre>
        )}
        restore={restore}
        onRestore={(revision, onDone) =>
          restore.mutate(
            { id: chart.id, revision, basedOn: chart.revision },
            { onSuccess: onDone },
          )
        }
        onClose={() => setDialog(undefined)}
      />
      {dialog === 'delete' && (
        <DeleteChartDialog
          chart={chart}
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          onExited={() => setDialog(undefined)}
          onDeleted={() => navigate(chartsPath, { replace: true })}
        />
      )}
    </>
  )
}
