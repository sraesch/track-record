import type { TFunction } from 'i18next'
import { cx } from '@graphite/react'
import { History } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import { ErrorAlert } from '../../pages/ErrorAlert'
import { Time } from '../../pages/Time'
import { Alert, Button, Dialog, ProgressBar, Stack } from '../../ui'
import './history.css'

/** What every revision of a chart or dashboard has. */
export type Revision = {
  revision: number
  title: string
  description: string
  created_at: string
}

type Props<R extends Revision> = {
  open: boolean
  /** The title of the chart or dashboard. */
  name: string
  /** Its current revision: restoring names it as the one it is based on. */
  current: number
  revisions: {
    data: readonly R[] | undefined
    error: Error | null
    refetch: () => void
  }
  /** The content of a revision: a spec, or variables and placements. */
  content: (revision: R) => ReactNode
  restore: {
    isPending: boolean
    error: Error | null
    reset: () => void
  }
  /** Restores a revision; calls `onDone` once it is saved. */
  onRestore: (revision: number, onDone: () => void) => void
  onClose: () => void
  onExited?: () => void
}

/**
 * The history of a chart or dashboard (FR-26): every revision, newest
 * first, with its content, and restoring one. Restoring saves the old
 * content as a new revision, so the history only grows.
 */
export function HistoryDialog<R extends Revision>({
  open,
  name,
  current,
  revisions,
  content,
  restore,
  onRestore,
  onClose,
  onExited,
}: Props<R>) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<number>()
  const [confirming, setConfirming] = useState(false)
  const list = revisions.data ?? []
  const selected = list.find((r) => r.revision === picked) ?? list[0]

  const pick = (revision: number) => {
    setPicked(revision)
    setConfirming(false)
    restore.reset()
  }

  return (
    <Dialog
      open={open}
      title={t('history.title', { name })}
      size="xl"
      closeButton
      onClose={restore.isPending ? undefined : onClose}
      onExited={() => {
        setPicked(undefined)
        setConfirming(false)
        restore.reset()
        onExited?.()
      }}
    >
      {revisions.error && !revisions.data ? (
        <ErrorAlert
          message={t('history.loadFailed', { message: revisions.error.message })}
          onRetry={revisions.refetch}
        />
      ) : !revisions.data ? (
        <ProgressBar />
      ) : (
        <div className="tr-history">
          <nav aria-label={t('history.revisions')}>
            <ul className="ui-list tr-history-list">
              {list.map((r) => (
                <li key={r.revision}>
                  <button
                    type="button"
                    className={cx(
                      'tr-history-item',
                      r.revision === selected?.revision && 'tr-history-picked',
                    )}
                    aria-current={r.revision === selected?.revision}
                    onClick={() => pick(r.revision)}
                  >
                    <span className="title-3">
                      {t('history.revision', { revision: r.revision })}
                      {r.revision === current && ` · ${t('history.current')}`}
                    </span>
                    <span className="ui-secondary">
                      <Time iso={r.created_at} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {selected && (
            <section
              className="tr-history-detail"
              aria-label={t('history.revision', { revision: selected.revision })}
            >
              <Stack gap={1}>
                <h3 className="title-3 ui-heading">{selected.title}</h3>
                {selected.description && (
                  <p className="ui-text ui-secondary">{selected.description}</p>
                )}
              </Stack>
              {content(selected)}
              {selected.revision !== current &&
                (confirming ? (
                  <Alert
                    tone="info"
                    role="none"
                    action={
                      <Stack row gap={1}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirming(false)}
                          disabled={restore.isPending}
                        >
                          {t('common.cancel')}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={restore.isPending}
                          onClick={() =>
                            onRestore(selected.revision, () => {
                              setConfirming(false)
                              setPicked(undefined)
                            })
                          }
                        >
                          {t('history.restore')}
                        </Button>
                      </Stack>
                    }
                  >
                    {t('history.confirm', {
                      revision: selected.revision,
                      next: current + 1,
                    })}
                  </Alert>
                ) : (
                  <div>
                    <Button
                      icon={History}
                      onClick={() => setConfirming(true)}
                    >
                      {t('history.restoreRevision', {
                        revision: selected.revision,
                      })}
                    </Button>
                  </div>
                ))}
              {restore.error && (
                <Alert tone="error">{restoreError(t, restore.error)}</Alert>
              )}
            </section>
          )}
        </div>
      )}
    </Dialog>
  )
}

function restoreError(t: TFunction, error: Error): string {
  if (error instanceof ApiError) {
    if (error.code === 'chart_changed' || error.code === 'dashboard_changed') {
      return t('history.changed')
    }
    if (error.code === 'reference_not_found') {
      return t('history.chartGone', { message: error.message })
    }
  }
  return error.message
}
