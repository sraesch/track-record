import { Checkbox, TextField } from '@graphite/react'
import { Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { VariableInput } from '../charts/variables/VariableInput'
import { varErrorText } from '../charts/variables/errors'
import { emptyDraft } from '../charts/variables/variables'
import { Button, IconButton, Select } from '../ui'
import {
  type RowError,
  rowVariable,
  type VarRow,
  variableTypes,
} from './dashboardModel'

type Props = {
  rows: readonly VarRow[]
  onChange: (rows: VarRow[]) => void
  errors: Record<number, RowError>
  /** Errors show once saving was tried. */
  showErrors: boolean
}

/**
 * The variables of a dashboard (FR-25): name, type, whether it is a list,
 * and an optional default. Their values are set on the dashboard page and
 * passed to the charts.
 */
export function VariablesEditor({ rows, onChange, errors, showErrors }: Props) {
  const { t } = useTranslation()
  const update = (key: number, change: Partial<VarRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...change } : r)))
  const errorText = (error: RowError | undefined): string | undefined => {
    if (!showErrors || !error) return undefined
    if (error.kind === 'default') return varErrorText(t, error.error)
    return error.kind === 'name'
      ? t('dashboards.variables.invalidName')
      : t('dashboards.variables.duplicate')
  }
  return (
    <div className="tr-dashboard-variables">
      {rows.length === 0 && (
        <p className="ui-text ui-secondary">{t('dashboards.variables.none')}</p>
      )}
      {rows.map((row) => {
        const error = errors[row.key]
        const nameError =
          error && error.kind !== 'default' ? errorText(error) : undefined
        const defaultError =
          error?.kind === 'default' ? errorText(error) : undefined
        return (
          <fieldset key={row.key} className="tr-dashboard-variable">
            <legend className="ui-sr-only">
              {t('dashboards.variables.legend', { name: row.name })}
            </legend>
            <TextField
              label={t('dashboards.variables.name')}
              value={row.name}
              onChange={(event) => update(row.key, { name: event.target.value })}
              error={nameError}
              className="ui-mono-input"
              autoComplete="off"
              spellCheck={false}
            />
            <Select
              label={t('dashboards.variables.type')}
              value={row.type}
              options={variableTypes.map((type) => ({
                value: type,
                label: t(`variables.typeName.${type}`),
              }))}
              onChange={(type) => {
                const next = { ...row, type }
                update(row.key, { type, draft: emptyDraft(rowVariable(next)) })
              }}
            />
            <Checkbox
              label={t('dashboards.variables.list')}
              checked={row.list}
              onCheckedChange={(list) => {
                const next = { ...row, list }
                update(row.key, { list, draft: emptyDraft(rowVariable(next)) })
              }}
            />
            <Checkbox
              label={t('dashboards.variables.hasDefault')}
              checked={row.hasDefault}
              onCheckedChange={(hasDefault) => update(row.key, { hasDefault })}
            />
            {row.hasDefault && (
              <div className="tr-dashboard-variable-default">
                <VariableInput
                  variable={{
                    ...rowVariable(row),
                    name: t('dashboards.variables.default'),
                  }}
                  draft={row.draft}
                  onChange={(draft) => update(row.key, { draft })}
                  error={defaultError}
                />
              </div>
            )}
            <IconButton
              icon={X}
              size="sm"
              label={t('dashboards.variables.remove', { name: row.name })}
              onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
            />
          </fieldset>
        )
      })}
      <div>
        <Button
          icon={Plus}
          size="sm"
          onClick={() => {
            const key = Math.max(-1, ...rows.map((r) => r.key)) + 1
            onChange([
              ...rows,
              {
                key,
                name: '',
                type: 'text',
                list: false,
                hasDefault: false,
                draft: '',
              },
            ])
          }}
        >
          {t('dashboards.variables.add')}
        </Button>
      </div>
    </div>
  )
}
