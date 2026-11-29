import { TextField } from '@graphite/react'
import { Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { Chart } from '../charts/pages/queries'
import { varErrorText } from '../charts/variables/errors'
import { VariableInput } from '../charts/variables/VariableInput'
import { type VarError, variablesOf } from '../charts/variables/variables'
import { Button, Select } from '../ui'
import {
  type EditorPlacement,
  type Mapping,
  mappingOf,
  setMapping,
  valueDraft,
  type VarRow,
} from './dashboardModel'
import { clampLayout, type Layout } from './placement'

type Props = {
  placement: EditorPlacement
  /** The chart it places, once loaded; none for a built-in or missing one. */
  chart: Chart | undefined
  /** The variables of the dashboard as they are being edited. */
  dashboardVariables: readonly VarRow[]
  onChange: (placement: EditorPlacement) => void
  onRemove: () => void
  /** Typed values that do not fit, by chart variable; shown once saving was tried. */
  errors?: Record<string, VarError>
}

const encode = (mapping: Mapping) =>
  mapping.kind === 'var' ? `var:${mapping.name}` : mapping.kind

function decode(value: string): Mapping {
  if (value.startsWith('var:')) return { kind: 'var', name: value.slice(4) }
  return value === 'value' ? { kind: 'value' } : { kind: 'auto' }
}

/**
 * The settings of one chart on a dashboard: its place on the grid (the
 * keyboard's way to move it) and where each of its variables takes its
 * value from (ADR 0022, "Variables").
 */
export function PlacementPanel({
  placement,
  chart,
  dashboardVariables,
  onChange,
  onRemove,
  errors = {},
}: Props) {
  const { t } = useTranslation()
  const variables = useMemo(
    () => (chart ? variablesOf(chart.spec) : []),
    [chart],
  )
  const setLayout = (field: keyof Layout, text: string) =>
    onChange({
      ...placement,
      layout: clampLayout({ ...placement.layout, [field]: Number(text) }),
    })

  return (
    <div className="tr-dashboard-panel">
      <fieldset className="tr-dashboard-layout">
        <legend className="g-label">{t('dashboards.placement.layout')}</legend>
        {(['x', 'y', 'w', 'h'] as const).map((field) => (
          <TextField
            key={field}
            label={t(`dashboards.placement.${field}`)}
            type="number"
            min={field === 'w' || field === 'h' ? 1 : 0}
            max={field === 'x' || field === 'w' ? 12 : undefined}
            value={String(placement.layout[field])}
            onChange={(event) => setLayout(field, event.target.value)}
            numeric
          />
        ))}
      </fieldset>

      {chart && variables.length === 0 && (
        <p className="ui-text ui-secondary">
          {t('dashboards.placement.noVariables')}
        </p>
      )}
      {variables.map((variable) => {
        const mapping = mappingOf(placement, variable.name)
        const sameName = dashboardVariables.some((v) => v.name === variable.name)
        const error = errors[variable.name]
        return (
          <div key={variable.name} className="tr-dashboard-mapping">
            <Select
              label={t('dashboards.placement.valueOf', { name: variable.name })}
              value={encode(mapping)}
              options={[
                {
                  value: 'auto',
                  label: sameName
                    ? t('dashboards.placement.sameName')
                    : variable.default !== undefined
                      ? t('dashboards.placement.chartDefault')
                      : t('dashboards.placement.noValue'),
                },
                ...dashboardVariables
                  .filter((v) => v.name !== '')
                  .map((v) => ({
                    value: `var:${v.name}`,
                    label: t('dashboards.placement.fromVariable', {
                      name: v.name,
                    }),
                  })),
                { value: 'value', label: t('dashboards.placement.fixed') },
              ]}
              onChange={(value) =>
                onChange(setMapping(placement, variable, decode(value)))
              }
            />
            {mapping.kind === 'value' && (
              <VariableInput
                variable={variable}
                draft={valueDraft(placement, variable)}
                onChange={(draft) =>
                  onChange({
                    ...placement,
                    drafts: { ...placement.drafts, [variable.name]: draft },
                  })
                }
                error={error ? varErrorText(t, error) : undefined}
              />
            )}
          </div>
        )
      })}
      <div>
        <Button icon={Trash2} variant="ghost" size="sm" onClick={onRemove}>
          {t('dashboards.placement.remove')}
        </Button>
      </div>
    </div>
  )
}
