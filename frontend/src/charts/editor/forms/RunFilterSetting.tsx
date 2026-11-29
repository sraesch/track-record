import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { IconButton, Select } from '../../../ui'
import { fieldLabel } from '../../variables/errors'
import {
  type RunFilterField,
  runFilterField,
  runFilterFields,
} from '../../variables/runFilterFields'
import { FilterFieldInput } from '../../variables/VariableInput'
import { problemsAt } from '../model/problems'
import { isVar } from '../model/types'
import { problemText, useFormContext } from './FormContext'
import { VarOr } from './VarOr'

type Props = {
  label: string
  value: unknown
  onChange: (value: unknown) => void
}

type Draft = string | string[]

/** A field's value as the run filter's inputs edit it. */
function draftOf(value: unknown): Draft {
  if (Array.isArray(value)) return value.map(String)
  return value === undefined || value === null ? '' : String(value)
}

/** A typed value as the spec holds it: numbers as numbers, lists as lists. */
function valueOf(field: RunFilterField, draft: Draft): unknown {
  if (field.list) return Array.isArray(draft) ? draft : draft === '' ? [] : [draft]
  const text = Array.isArray(draft) ? (draft[0] ?? '') : draft
  if (field.type === 'number' && text.trim() !== '' && Number.isFinite(Number(text))) {
    return Number(text)
  }
  return text
}

/**
 * The run filter of a source (FR-11): the fields it sets, one input each,
 * and a field to add another. Each field can be a variable of the field's
 * type (`{"sut_branch": {"var": "branch"}}`).
 */
export function RunFilterSetting({ label, value, onChange }: Props) {
  const { t } = useTranslation()
  const { problems } = useFormContext()
  const filter =
    typeof value === 'object' && value !== null && !Array.isArray(value) && !isVar(value)
      ? (value as Record<string, unknown>)
      : {}
  const used = Object.keys(filter)
  const free = runFilterFields.filter((f) => !used.includes(f.name))
  const set = (name: string, next: unknown) => onChange({ ...filter, [name]: next })
  const remove = (name: string) => {
    const next = { ...filter }
    delete next[name]
    onChange(next)
  }
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label">{label}</legend>
      {used.length === 0 && (
        <p className="ui-text ui-secondary">{t('variables.filterEmpty')}</p>
      )}
      {used.map((name) => {
        const field = runFilterField(name)
        const fieldName = fieldLabel(t, name)
        const error = problemText(problemsAt(problems, `filter.${name}`))
        return (
          <div key={name} className="tr-editor-rowcard">
            {field ? (
              <VarOr
                label={fieldName}
                expect={{ type: field.type, list: field.list }}
                value={filter[name]}
                onChange={(next) => set(name, next)}
                empty={field.list ? [] : ''}
                error={error}
              >
                <FilterFieldInput
                  field={field}
                  value={draftOf(filter[name])}
                  onChange={(draft) => set(name, valueOf(field, draft))}
                />
              </VarOr>
            ) : (
              <p className="ui-text">
                <code>{name}</code>
              </p>
            )}
            <IconButton
              className="tr-editor-remove-row"
              icon={X}
              size="sm"
              label={t('variables.removeField', { field: fieldName })}
              onClick={() => remove(name)}
            />
            {error && <p className="ui-text tr-editor-error">{error}</p>}
          </div>
        )
      })}
      {free.length > 0 && (
        <Select<string>
          label={t('variables.addField')}
          value=""
          options={[
            { value: '', label: t('variables.addFieldPlaceholder') },
            ...free.map((f) => ({ value: f.name, label: fieldLabel(t, f.name) })),
          ]}
          onChange={(name) => {
            if (name) set(name, runFilterField(name)?.list ? [] : '')
          }}
        />
      )}
    </fieldset>
  )
}
