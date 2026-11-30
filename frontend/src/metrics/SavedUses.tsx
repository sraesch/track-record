import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

type Ref = { id: number; title: string }

type Props = {
  charts: readonly Ref[]
  dashboards: readonly Ref[]
}

/** Whether saved charts or dashboards use a metric (FR-26). */
export function hasSavedUses({ charts, dashboards }: Props): boolean {
  return charts.length > 0 || dashboards.length > 0
}

/**
 * The saved charts and dashboards that use a metric or derived metric, as
 * links. Renders nothing when there are none.
 */
export function SavedUses({ charts, dashboards }: Props) {
  const { t } = useTranslation()
  const list = (refs: readonly Ref[], path: string) =>
    refs.map((r, i) => (
      <span key={r.id}>
        {i > 0 && ', '}
        <Link to={`/${path}/${r.id}`}>{r.title}</Link>
      </span>
    ))
  return (
    <>
      {charts.length > 0 && (
        <>
          {' '}
          {t('metricUses.charts')} {list(charts, 'charts')}.
        </>
      )}
      {dashboards.length > 0 && (
        <>
          {' '}
          {t('metricUses.dashboards')} {list(dashboards, 'dashboards')}.
        </>
      )}
    </>
  )
}
