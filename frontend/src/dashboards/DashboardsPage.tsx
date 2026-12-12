import { TextField } from '@graphite/react'
import { Copy, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { matchesSearch } from '../charts/pages/chartModel'
import { HelpLink } from '../help/HelpLink'
import { ConfirmDialog } from '../pages/ConfirmDialog'
import { EmptyState } from '../pages/EmptyState'
import { ErrorAlert } from '../pages/ErrorAlert'
import { PageHeader } from '../pages/PageHeader'
import { SearchField } from '../pages/SearchField'
import { Time } from '../pages/Time'
import {
  Alert,
  Button,
  IconButton,
  ProgressBar,
  Table,
  TextArea,
  VisuallyHidden,
} from '../ui'
import { dashboardHref, editParam } from './paths'
import {
  type DashboardSummary,
  dashboardKeys,
  fetchDashboard,
  useCreateDashboard,
  useDashboards,
  useDeleteDashboard,
} from './queries'
import { useQueryClient } from '@tanstack/react-query'
import './dashboards.css'

/**
 * The saved dashboards (FR-25, FR-26): each arranges charts and passes
 * its variables to them. Created, duplicated and deleted here; the search
 * is in the URL (FR-21).
 */
export function DashboardsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.get('q') ?? ''
  const dashboards = useDashboards()
  const shown = useMemo(
    () => (dashboards.data ?? []).filter((d) => matchesSearch(d, search)),
    [dashboards.data, search],
  )
  const [creating, setCreating] = useState({ open: false, key: 0 })
  const [deleting, setDeleting] = useState<{
    dashboard: DashboardSummary
    open: boolean
  }>()
  const create = useCreateDashboard()
  const [copying, setCopying] = useState<number>()
  const [copyError, setCopyError] = useState<Error>()

  /** Saves a copy of a dashboard and opens it. */
  const duplicate = async (id: number) => {
    setCopying(id)
    setCopyError(undefined)
    try {
      const source = await queryClient.fetchQuery({
        queryKey: dashboardKeys.one(id),
        queryFn: () => fetchDashboard(id),
      })
      const copy = await create.mutateAsync({
        title: t('dashboards.copyOf', { title: source.title }),
        description: source.description,
        variables: source.variables,
        placements: source.placements,
      })
      navigate(dashboardHref(copy.id))
    } catch (error) {
      setCopyError(error as Error)
      // It may have been deleted meanwhile.
      void dashboards.refetch()
    } finally {
      setCopying(undefined)
    }
  }

  return (
    <>
      <PageHeader
        title={t('nav.items.dashboards')}
        description={t('pages.dashboards.description')}
        actions={
          <span className="ui-inline-row">
            <HelpLink topic="dashboards" subject={t('nav.items.dashboards')} />
            <Button
              variant="primary"
              icon={Plus}
              onClick={() => setCreating((c) => ({ open: true, key: c.key + 1 }))}
            >
              {t('dashboards.create')}
            </Button>
          </span>
        }
      />
      <div className="tr-chart-list-toolbar">
        <SearchField
          label={t('dashboards.search')}
          value={search}
          onChange={(q) => setSearchParams(q ? { q } : {}, { replace: true })}
        />
      </div>
      <div className="tr-chart-list-progress">
        {dashboards.isFetching && <ProgressBar />}
      </div>
      {copyError && (
        <Alert tone="error">
          {t('dashboards.duplicateFailed', { message: copyError.message })}
        </Alert>
      )}

      {dashboards.isError && !dashboards.data ? (
        <ErrorAlert
          message={t('dashboards.loadFailed', {
            message: dashboards.error.message,
          })}
          onRetry={() => dashboards.refetch()}
        />
      ) : !dashboards.data ? null : shown.length === 0 ? (
        <EmptyState>
          {dashboards.data.length === 0
            ? t('dashboards.empty')
            : t('dashboards.noMatch')}
        </EmptyState>
      ) : (
        <>
          <Table framed aria-label={t('nav.items.dashboards')}>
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
              {shown.map((dashboard) => (
                <tr key={dashboard.id}>
                  <td className="ui-wrap-cell">
                    <Link className="ui-link" to={dashboardHref(dashboard.id)}>
                      {dashboard.title}
                    </Link>
                  </td>
                  <td className="ui-wrap-cell ui-secondary">
                    {dashboard.description}
                  </td>
                  <td className="g-r">{dashboard.revision}</td>
                  <td>
                    <Time iso={dashboard.updated_at} />
                  </td>
                  <td className="g-r ui-nowrap">
                    <IconButton
                      size="sm"
                      icon={Copy}
                      label={t('dashboards.duplicateNamed', {
                        title: dashboard.title,
                      })}
                      tooltip={t('chartPages.duplicate')}
                      loading={copying === dashboard.id}
                      disabled={copying !== undefined}
                      onClick={() => duplicate(dashboard.id)}
                    />
                    <IconButton
                      size="sm"
                      icon={Trash2}
                      label={t('dashboards.deleteNamed', {
                        title: dashboard.title,
                      })}
                      tooltip={t('common.delete')}
                      onClick={() => setDeleting({ dashboard, open: true })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="ui-text ui-secondary tr-chart-list-count">
            {t('dashboards.count', { count: shown.length })}
          </p>
        </>
      )}

      <CreateDashboardDialog
        key={creating.key}
        open={creating.open}
        onClose={() => setCreating((c) => ({ ...c, open: false }))}
      />
      {deleting && (
        <DeleteDashboardDialog
          dashboard={deleting.dashboard}
          open={deleting.open}
          onClose={() => setDeleting({ ...deleting, open: false })}
          onExited={() => setDeleting(undefined)}
        />
      )}
    </>
  )
}

/** Asks for the title of a new dashboard and opens it for editing. */
function CreateDashboardDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const create = useCreateDashboard()
  return (
    <ConfirmDialog
      open={open}
      title={t('dashboards.createTitle')}
      confirmLabel={t('dashboards.createConfirm')}
      canConfirm={title.trim() !== ''}
      pending={create.isPending}
      error={create.error}
      onClose={onClose}
      onConfirm={() =>
        create.mutate(
          { title: title.trim(), description: description.trim() },
          {
            onSuccess: (dashboard) =>
              navigate(dashboardHref(dashboard.id, `?${editParam}=1`)),
          },
        )
      }
    >
      <TextField
        label={t('chartPages.columns.title')}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        autoComplete="off"
        required
      />
      <TextArea
        label={t('chartPages.columns.description')}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        rows={2}
      />
    </ConfirmDialog>
  )
}

type DeleteProps = {
  dashboard: { id: number; title: string }
  open: boolean
  onClose: () => void
  onExited?: () => void
  onDeleted?: () => void
}

/** Asks before a dashboard is deleted; the charts it places stay. */
export function DeleteDashboardDialog({
  dashboard,
  open,
  onClose,
  onExited,
  onDeleted,
}: DeleteProps) {
  const { t } = useTranslation()
  const remove = useDeleteDashboard()
  return (
    <ConfirmDialog
      open={open}
      title={t('dashboards.delete.title', { title: dashboard.title })}
      confirmLabel={t('common.delete')}
      destructive
      pending={remove.isPending}
      error={remove.error}
      onClose={onClose}
      onExited={() => {
        remove.reset()
        onExited?.()
      }}
      onConfirm={() =>
        remove.mutate(dashboard.id, {
          onSuccess: () => {
            onClose()
            onDeleted?.()
          },
        })
      }
    >
      <p className="ui-text">{t('dashboards.delete.text')}</p>
    </ConfirmDialog>
  )
}
