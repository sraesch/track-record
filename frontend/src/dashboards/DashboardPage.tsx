import { ArrowLeft, History, Pencil, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { isNotFound } from '../api/client'
import { HistoryDialog } from '../charts/history/HistoryDialog'
import { parseId } from '../charts/pages/chartModel'
import { useUrlValues } from '../charts/variables/useUrlValues'
import { VariableForm } from '../charts/variables/VariableForm'
import { HelpLink } from '../help/HelpLink'
import { EmptyState } from '../pages/EmptyState'
import { ErrorAlert } from '../pages/ErrorAlert'
import { PageHeader } from '../pages/PageHeader'
import { Section } from '../pages/Section'
import { Alert, Button, LinkButton, ProgressBar, Stack } from '../ui'
import { DeleteDashboardDialog } from './DashboardsPage'
import { DashboardEditor } from './DashboardEditor'
import { DashboardGrid } from './grid/DashboardGrid'
import { dashboardsPath, editParam } from './paths'
import { placedKey, placedKeys, placementKey } from './placement'
import { PlacementCard } from './PlacementCard'
import {
  type Dashboard,
  type DashboardRevision,
  useDashboard,
  useDashboardRevisions,
  usePlacedCharts,
  useRestoreDashboard,
} from './queries'
import './dashboards.css'

/**
 * One dashboard (FR-21, FR-25: /dashboards/:id): its charts on a grid,
 * each run with the values the dashboard passes to it. The values of the
 * dashboard's variables are in the URL (`?v.<name>=`), so a link shows
 * the same view; `?edit=1` opens it for editing.
 */
export function DashboardPage() {
  const { t } = useTranslation()
  const id = parseId(useParams().dashboardId)
  const dashboard = useDashboard(id)
  const [searchParams] = useSearchParams()
  const editing = searchParams.get(editParam) === '1'

  const back = (
    <LinkButton
      to={dashboardsPath}
      variant="ghost"
      size="sm"
      icon={ArrowLeft}
      className="tr-chart-back"
    >
      {t('dashboards.back')}
    </LinkButton>
  )

  if (id === undefined || !dashboard.data) {
    return (
      <>
        <PageHeader title={t('dashboards.titleLoading')} before={back} />
        {id !== undefined && dashboard.isPending ? (
          <ProgressBar />
        ) : id === undefined || isNotFound(dashboard.error) ? (
          <EmptyState>{t('dashboards.notFound')}</EmptyState>
        ) : (
          <ErrorAlert
            message={t('dashboards.loadOneFailed', {
              message: dashboard.error?.message ?? '',
            })}
            onRetry={() => dashboard.refetch()}
          />
        )}
      </>
    )
  }
  return editing ? (
    // The editor keeps the revision it started from until it is left.
    <DashboardEditor
      key={dashboard.data.id}
      dashboard={dashboard.data}
      back={back}
    />
  ) : (
    <DashboardView
      dashboard={dashboard.data}
      back={back}
      notice={
        dashboard.isError && (
          <ErrorAlert
            message={t('dashboards.refreshFailed', {
              message: dashboard.error.message,
            })}
            onRetry={() => dashboard.refetch()}
          />
        )
      }
    />
  )
}

type Dialog = 'history' | 'delete'

function DashboardView({
  dashboard,
  back,
  notice,
}: {
  dashboard: Dashboard
  back: React.ReactNode
  /** Shown first below the header, e.g. that refreshing failed. */
  notice?: React.ReactNode
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { values, invalid } = useUrlValues(dashboard.variables)
  const invalidNames = useMemo(() => Object.keys(invalid), [invalid])
  const keys = useMemo(() => placedKeys(dashboard.placements), [dashboard])
  const charts = usePlacedCharts(keys)
  const [dialog, setDialog] = useState<Dialog>()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const revisions = useDashboardRevisions(dashboard.id, dialog === 'history')
  const restore = useRestoreDashboard()

  const items = dashboard.placements.map((placement, i) => {
    const chartKey = placedKey(placement.chart)
    const chart =
      chartKey === undefined ? undefined : charts[keys.indexOf(chartKey)]
    return {
      key: placementKey(i),
      layout: placement.layout,
      content: (
        <PlacementCard
          placement={placement}
          chart={chart}
          dashboardVariables={dashboard.variables}
          dashboardValues={values}
          invalidValues={invalidNames}
        />
      ),
    }
  })

  // Editing replaces the entry of the view, and leaving it replaces it
  // again: Back then goes to where the dashboard was opened from.
  const edit = () => {
    const next = new URLSearchParams(searchParams)
    next.set(editParam, '1')
    setSearchParams(next, { replace: true })
  }

  return (
    <>
      <PageHeader
        title={dashboard.title}
        description={dashboard.description || undefined}
        before={back}
        actions={
          <Stack row gap={1} wrap>
            <HelpLink topic="dashboards" subject={t('nav.items.dashboards')} />
            <Button icon={Pencil} onClick={edit}>
              {t('dashboards.edit')}
            </Button>
            <Button icon={History} onClick={() => setDialog('history')}>
              {t('history.action')}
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
        {dashboard.problems.length > 0 && (
          <Alert tone="warning" title={t('dashboards.problems')}>
            <ul className="tr-chart-run-problems">
              {dashboard.problems.map((problem, i) => (
                <li key={i}>
                  <code className="ui-code">{problem.setting}</code>{' '}
                  {problem.message}
                </li>
              ))}
            </ul>
          </Alert>
        )}
        {dashboard.variables.length > 0 && (
          <Section title={t('variables.title')}>
            <VariableForm
              variables={dashboard.variables}
              label={t('variables.label', { title: dashboard.title })}
            />
          </Section>
        )}
        {items.length === 0 ? (
          <EmptyState dashed>
            {t('dashboards.noCharts')}{' '}
            <Button variant="ghost" size="sm" icon={Pencil} onClick={edit}>
              {t('dashboards.edit')}
            </Button>
          </EmptyState>
        ) : (
          <DashboardGrid items={items} editable={false} />
        )}
      </Stack>

      <HistoryDialog<DashboardRevision>
        open={dialog === 'history'}
        name={dashboard.title}
        current={dashboard.revision}
        revisions={revisions}
        content={(revision) => (
          <pre className="ui-pre">
            {JSON.stringify(
              {
                variables: revision.variables,
                placements: revision.placements,
              },
              null,
              2,
            )}
          </pre>
        )}
        restore={restore}
        onRestore={(revision, onDone) =>
          restore.mutate(
            { id: dashboard.id, revision, basedOn: dashboard.revision },
            { onSuccess: onDone },
          )
        }
        onClose={() => setDialog(undefined)}
      />
      {dialog === 'delete' && (
        <DeleteDashboardDialog
          dashboard={dashboard}
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          onExited={() => setDialog(undefined)}
          onDeleted={() => navigate(dashboardsPath, { replace: true })}
        />
      )}
    </>
  )
}
