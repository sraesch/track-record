import { TextField } from '@graphite/react'
import { Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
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
import {
  clampLayout,
  gridColumns,
  type Layout,
  maxHeight,
} from './placement'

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

function encode(mapping: Mapping): string {
  switch (mapping.kind) {
    case 'var':
      return `var:${mapping.key}`
    case 'missing':
      return `missing:${mapping.name}`
    default:
      return mapping.kind
  }
}

function decode(value: string): Mapping {
  if (value.startsWith('var:')) return { kind: 'var', key: Number(value.slice(4)) }
  if (value.startsWith('missing:')) return { kind: 'missing', name: value.slice(8) }
  return value === 'value' ? { kind: 'value' } : { kind: 'auto' }
}

/**
 * The settings of one chart on a dashboard: its place on the grid (the
 * keyboard's way to move it) and where each of its variables takes its
 * value from (docs/rest/chart-spec.md, "Variables").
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
  const setLayout = (field: keyof Layout, value: number) =>
    onChange({
      ...placement,
      layout: clampLayout({ ...placement.layout, [field]: value }),
    })
  const { x, w } = placement.layout

  return (
    <div className="tr-dashboard-panel">
      <fieldset className="tr-dashboard-layout">
        <legend className="g-label">{t('dashboards.placement.layout')}</legend>
        {(['x', 'y', 'w', 'h'] as const).map((field) => (
          <LayoutField
            key={field}
            label={t(`dashboards.placement.${field}`)}
            value={placement.layout[field]}
            min={field === 'w' || field === 'h' ? 1 : 0}
            max={
              field === 'x'
                ? gridColumns - w
                : field === 'w'
                  ? gridColumns - x
                  : field === 'h'
                    ? Math.max(maxHeight, placement.layout.h)
                    : undefined
            }
            onChange={(value) => setLayout(field, value)}
          />
        ))}
      </fieldset>

      {chart && variables.length === 0 && (
        <p className="ui-text ui-secondary">
          {t('dashboards.placement.noVariables')}
        </p>
      )}
      {variables.map((variable) => {
        const mapping = mappingOf(placement, variable.name, dashboardVariables)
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
                      : variable.optional
                        ? t('dashboards.placement.leftOut')
                        : t('dashboards.placement.noValue'),
                },
                ...dashboardVariables.map((v) => ({
                  value: `var:${v.key}`,
                  label: t('dashboards.placement.fromVariable', {
                    name: v.name,
                  }),
                })),
                ...(mapping.kind === 'missing'
                  ? [
                      {
                        value: encode(mapping),
                        label: t('dashboards.placement.missingVariable', {
                          name: mapping.name,
                        }),
                      },
                    ]
                  : []),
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

type LayoutFieldProps = {
  label: string
  value: number
  min: number
  max?: number
  onChange: (value: number) => void
}

/**
 * A cell count of the layout. What is typed applies when the field loses
 * the focus or on Enter, if it is a whole number in range; the field then
 * shows where the chart is, which compaction may have changed. Anything
 * else is put back.
 */
function LayoutField({ label, value, min, max, onChange }: LayoutFieldProps) {
  const [text, setText] = useState(String(value))
  const [shown, setShown] = useState(value)
  // The layout changed elsewhere (dragging, compaction, a commit): show it.
  if (value !== shown) {
    setShown(value)
    setText(String(value))
  }
  const commit = () => {
    const n = Number(text)
    const ok =
      text.trim() !== '' &&
      Number.isInteger(n) &&
      n >= min &&
      (max === undefined || n <= max)
    if (ok && n !== value) onChange(n)
    // Show the layout as it is after the change (NaN never equals it).
    setShown(Number.NaN)
  }
  return (
    <TextField
      label={label}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        }
      }}
      numeric
    />
  )
}
