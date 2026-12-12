// Indeterminate progress drawn with CSS: a styled <progress> cannot show the
// moving bar in every browser, so these are elements with role progressbar.
/* oxlint-disable jsx-a11y/prefer-tag-over-role */
import { cx } from '@graphite/react'
import { LoaderCircle } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'

type ProgressBarProps = {
  label?: string
  /** How far it is, from 0 to 1; left out for loading without a known end. */
  value?: number
  className?: string
  style?: CSSProperties
}

/** A thin bar for loading, e.g. above a table; with `value`, how far it is. */
export function ProgressBar({ label, value, className, style }: ProgressBarProps) {
  const { t } = useTranslation()
  const known = value !== undefined && Number.isFinite(value)
  const percent = known ? Math.round(Math.min(Math.max(value, 0), 1) * 100) : 0
  return (
    <div
      role="progressbar"
      aria-label={label ?? t('common.loading')}
      {...(known ? { 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent } : {})}
      className={cx('ui-progress', known && 'ui-progress-value', className)}
      style={known ? { ...style, ['--ui-progress' as string]: `${percent}%` } : style}
    />
  )
}

/** A spinning circle, e.g. inside a field while it checks its value. */
export function Spinner({ size = 16, label }: { size?: number; label?: string }) {
  const { t } = useTranslation()
  return (
    <span role="progressbar" aria-label={label ?? t('common.loading')} style={{ display: 'inline-flex' }}>
      <LoaderCircle size={size} className="ui-spinner" aria-hidden />
    </span>
  )
}

type SkeletonProps = {
  /** `rect` (default) for blocks, `text` for a line of text. */
  variant?: 'rect' | 'text'
  width?: number | string
  height?: number | string
  /** Names it for screen readers (e.g. "Loading…"); otherwise it is hidden from them. */
  label?: string
  className?: string
}

/** Grey placeholder in the shape of content that is loading. */
export function Skeleton({ variant = 'rect', width, height, label, className }: SkeletonProps) {
  return (
    <span
      className={cx('ui-skeleton', variant === 'text' && 'ui-skeleton-text', className)}
      style={{ width, height }}
      {...(label ? { role: 'progressbar', 'aria-label': label } : { 'aria-hidden': true })}
    />
  )
}
