import { useTranslation } from 'react-i18next'
import type { Unit } from '../api/client'
import { Chip, Tooltip } from '../ui'

type Props = {
  symbol: string
  /**
   * What the server says of the unit (FR-13a): whether it is or contains a
   * custom unit, and the quantity it measures.
   */
  custom: boolean
  quantity?: string | null
  /** The catalogue by symbol; undefined while it loads. */
  catalogue: ReadonlyMap<string, Unit> | undefined
}

/**
 * A unit symbol. Catalogue units name their unit and quantity on hover,
 * units built from them (`kB/ms`) the quantity; custom units, which convert
 * only to units built from the same custom units, are marked.
 */
export function UnitLabel({ symbol, custom, quantity, catalogue }: Props) {
  const { t } = useTranslation()
  const unit = catalogue?.get(symbol)
  const text =
    symbol === '' ? (
      <span className="ui-secondary">{t('metrics.unit.dimensionless')}</span>
    ) : (
      <code className="ui-code">{symbol}</code>
    )

  if (custom) {
    return (
      <span className="ui-inline-row" style={{ gap: 'var(--space-2)' }}>
        {text}
        <Tooltip title={t('metrics.unit.customHint')}>
          <Chip tone="warning" outlined>
            {t('metrics.unit.custom')}
          </Chip>
        </Tooltip>
      </span>
    )
  }
  const title = unit
    ? t('metrics.unit.known', { name: unit.name, quantity: unit.quantity })
    : quantity
      ? t('metrics.unit.combined', { quantity })
      : t('metrics.unit.combinedNoQuantity')
  return (
    <Tooltip title={title}>
      <span>{text}</span>
    </Tooltip>
  )
}
