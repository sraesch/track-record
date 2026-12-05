import { Switch } from '@graphite/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Select } from '../../../ui'
import type { VarExpect } from '../model/catalogue'
import { isVar } from '../model/types'
import { useFormContext } from './FormContext'
import { variablesFor } from './options'
import { LabelHelp, WithHelp } from './SettingHelp'

type Props = {
  /** The label of the setting. */
  label: string
  expect: VarExpect
  value: unknown
  onChange: (value: unknown) => void
  /** The value when the variable is switched off (undefined leaves it out). */
  empty: unknown
  /** The field for a literal value. */
  children: ReactNode
  error?: string
  /** The field is one line high (a checkbox): the switch sits beside it. */
  inline?: boolean
  /** The link to the help on the setting, also next to the choice of a variable. */
  helpLink?: ReactNode
}

/**
 * A setting that a variable can stand for (docs/rest/chart-spec.md,
 * "Variables"): its field for a value, or a choice of the chart's variables of
 * a fitting type, and a switch between them.
 */
export function VarOr({ label, expect, value, onChange, empty, children, error, inline, helpLink }: Props) {
  const { t } = useTranslation()
  const { variables } = useFormContext()
  const bound = isVar(value)
  const fitting = variablesFor(variables, expect)
  const current = bound ? value.var : ''
  // A variable named in the spec but not declared, or of another type, is
  // still shown, so that it can be changed.
  const names = fitting.map((v) => v.name)
  if (bound && !names.includes(current)) names.unshift(current)

  return (
    <div className="tr-editor-varor" data-inline={inline && !bound ? '' : undefined}>
      <div className="ui-grow">
        {bound ? (
          <WithHelp link={helpLink}>
            <Select<string>
              label={label}
              value={current}
              onChange={(name) => onChange({ var: name })}
              options={[
                ...(current === '' ? [{ value: '', label: t('chartEditor.chooseVariable') }] : []),
                ...names.map((name) => ({ value: name, label: name })),
              ]}
              // Without a variable to choose, the hint says what to do; the
              // server's `there is no variable ""` would only repeat it.
              {...(current === '' && fitting.length === 0
                ? { help: t('chartEditor.noFittingVariable') }
                : { error })}
            />
          </WithHelp>
        ) : (
          children
        )}
      </div>
      <div className="tr-editor-varswitch">
        <Switch
          label={t('chartEditor.variable')}
          aria-label={t('chartEditor.useVariable', { setting: label })}
          checked={bound}
          onCheckedChange={(on) =>
            onChange(on ? { var: fitting[0]?.name ?? '' } : empty)
          }
        />
        {/* How variables stand for settings, while one does. */}
        {bound && <LabelHelp topic="variableInSetting" subject={t('chartEditor.variable')} />}
      </div>
    </div>
  )
}
