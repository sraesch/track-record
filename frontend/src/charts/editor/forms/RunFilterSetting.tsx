import { X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton, Select } from '../../../ui'
import { fieldLabel } from '../../variables/errors'
import {
  type RunFilterField,
  runFilterField,
  runFilterFields,
} from '../../variables/runFilterFields'
import { FilterFieldInput } from '../../variables/VariableInput'
import { parseFilterField } from '../../variables/variables'
import { problemsAt } from '../model/problems'
import { isVar } from '../model/types'
import { problemText, useFormContext } from './FormContext'
import { VarOr } from './VarOr'

type Props = {
  label: string
  value: unknown
  onChange: (value: unknown) => void
  /** A link to the help next to the label. */
  help?: ReactNode
}

type Draft = string | string[]

/** A field's value as the run filter's inputs edit it. */
function draftOf(value: unknown): Draft {
  if (Array.isArray(value)) return value.map(String)
  return value === undefined || value === null ? '' : String(value)
}

/**
 * A typed value as the spec holds it, by the rules of the variable form
 * (`parseFilterField`): numbers as numbers, lists without blank items, and
 * an empty field as undefined (left out; the server would read `""` as
 * runs with an empty value). A value those rules reject is kept as typed,
 * so that the server's check shows the problem at the field and nothing
 * typed is lost.
 */
function valueOf(field: RunFilterField, draft: Draft): unknown {
  const parsed = parseFilterField(field.name, draft)
  if ('value' in parsed) return parsed.value
  if (field.list) return Array.isArray(draft) ? draft : [draft]
  return Array.isArray(draft) ? (draft[0] ?? '') : draft
}

/**
 * The run filter of a source (FR-11): the fields it sets, one input each,
 * and a field to add another. Each field can be a variable of the field's
 * type (`{"sut_branch": {"var": "branch"}}`).
 */
export function RunFilterSetting({ label, value, onChange, help }: Props) {
  const { t } = useTranslation()
  const { problems, node } = useFormContext()
  const filter =
    typeof value === 'object' && value !== null && !Array.isArray(value) && !isVar(value)
      ? (value as Record<string, unknown>)
      : {}
  // The rows in the order they are shown, kept here: a field without a
  // value is not in the spec but keeps its row, and a row keeps its place
  // (and the focus) when its value is cleared or typed again. Rows belong
  // to one node: the form stays mounted when another node takes the place
  // of this one. Fields of the spec that the rows lack come last.
  const [rows, setRows] = useState<{ node: string; names: string[] }>(() => ({
    node,
    names: Object.keys(filter),
  }))
  const own = rows.node === node ? rows.names : []
  const used = [...own, ...Object.keys(filter).filter((name) => !own.includes(name))]
  const setUsed = (names: string[]) => setRows({ node, names })
  const free = runFilterFields.filter((f) => !used.includes(f.name))
  const without = (name: string) => {
    const next = { ...filter }
    delete next[name]
    return next
  }
  const set = (name: string, next: unknown) => {
    setUsed(used)
    if (next === undefined || (Array.isArray(next) && next.length === 0) || next === '') {
      if (name in filter) onChange(without(name))
    } else {
      onChange({ ...filter, [name]: next })
    }
  }
  const remove = (name: string) => {
    setUsed(used.filter((n) => n !== name))
    if (name in filter) onChange(without(name))
  }
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label tr-editor-legend">
        {label}
        {help}
      </legend>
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
            {/* A variable shows its problem in its own field. */}
            {error && !isVar(filter[name]) && (
              <p className="ui-text tr-editor-error">{error}</p>
            )}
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
            if (name) setUsed([...used, name])
          }}
        />
      )}
    </fieldset>
  )
}
