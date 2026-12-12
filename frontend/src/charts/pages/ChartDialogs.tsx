import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { useDeleteChart } from './queries'

type DeleteProps = {
  chart: { id: number; title: string }
  open: boolean
  onClose: () => void
  onExited?: () => void
  onDeleted?: () => void
}

/**
 * Asks before a chart is deleted with all its revisions. The server keeps
 * a chart that a dashboard places (409, `chart_in_use`) and says which.
 */
export function DeleteChartDialog({
  chart,
  open,
  onClose,
  onExited,
  onDeleted,
}: DeleteProps) {
  const { t } = useTranslation()
  const remove = useDeleteChart()
  const error =
    remove.error instanceof ApiError && remove.error.code === 'chart_in_use'
      ? new Error(t('chartPages.delete.inUse', { message: remove.error.message }))
      : remove.error
  return (
    <ConfirmDialog
      open={open}
      title={t('chartPages.delete.title', { title: chart.title })}
      confirmLabel={t('common.delete')}
      destructive
      pending={remove.isPending}
      error={error}
      onClose={onClose}
      onExited={() => {
        remove.reset()
        onExited?.()
      }}
      onConfirm={() =>
        remove.mutate(chart.id, {
          onSuccess: () => {
            onClose()
            onDeleted?.()
          },
        })
      }
    >
      <p className="ui-text">{t('chartPages.delete.text')}</p>
    </ConfirmDialog>
  )
}
