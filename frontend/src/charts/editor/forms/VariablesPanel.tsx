import { Checkbox, TextField } from '@graphite/react'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, IconButton, Select } from '../../../ui'
import { varErrorText } from '../../variables/errors'
import { VariableInput } from '../../variables/VariableInput'
import {
  type Draft,
  draftOf,
  emptyDraft,
  isEmptyDraft,
  isVariableName,
  parseDraft,
  type Variable,
  type VariableType,
  variableTypes,
} from '../../variables/variables'
import { problemsAt } from '../model/problems'
import type { ChartProblem } from '../model/types'
import { problemText } from './FormContext'
import { LabelHelp } from './SettingHelp'

type Props = {
  variables: readonly Variable[]
  onChange: (variables: Variable[]) => void
  /** Renames a variable with the settings it stands for. */
  onRename: (name: string, next: string) => void
  /** Problems of the spec (`variables[0].default`). */
  problems: readonly ChartProblem[]
}

/**
 * The variables of a chart (docs/rest/chart-spec.md, "Variables"): name, type,
 * a list or not, and a default, or optional. Settings of nodes use them through
 * the switch next to each setting that takes one.
 */
export function VariablesPanel({ variables, onChange, onRename, problems }: Props) {
  const { t } = useTranslation()
  const set = (index: number, variable: Variable) =>
    onChange(variables.map((v, i) => (i === index ? variable : v)))
  const add = () => {
    const names = variables.map((v) => v.name)
    let n = variables.length + 1
    while (names.includes(`var${n}`)) n++
    onChange([...variables, { name: `var${n}`, type: 'text' }])
  }
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label tr-editor-legend">
        {t('chartEditor.variables.title')}
        <LabelHelp topic="chartVariables" subject={t('chartEditor.variables.title')} />
      </legend>
      <p className="ui-text ui-secondary">{t('chartEditor.variables.help')}</p>
      {variables.map((variable, index) => (
        <VariableRow
          // A new type starts a new default: the row is made again.
          key={`${index}:${variable.type}:${variable.list === true}`}
          n={index + 1}
          variable={variable}
          names={variables.filter((_, i) => i !== index).map((v) => v.name)}
          onChange={(next) => set(index, next)}
          onRename={(next) => onRename(variable.name, next)}
          onRemove={() => onChange(variables.filter((_, i) => i !== index))}
          error={problemText(problemsAt(problems, `variables[${index}]`))}
        />
      ))}
      <div>
        <Button size="sm" icon={Plus} onClick={add}>
          {t('chartEditor.variables.add')}
        </Button>
      </div>
    </fieldset>
  )
}

const draftFor = (variable: Variable): Draft =>
  variable.default === undefined ? emptyDraft(variable) : draftOf(variable, variable.default)

function VariableRow({
  n,
  variable,
  names,
  onChange,
  onRename,
  onRemove,
  error,
}: {
  n: number
  variable: Variable
  names: readonly string[]
  onChange: (variable: Variable) => void
  onRename: (next: string) => void
  onRemove: () => void
  error?: string
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<Draft>(() => draftFor(variable))
  // A default set from elsewhere (another row in this place after a
  // removal, JSON) replaces the text; one this row wrote keeps it.
  const [seen, setSeen] = useState<unknown>(variable.default)
  if (JSON.stringify(seen) !== JSON.stringify(variable.default)) {
    setSeen(variable.default)
    setDraft(draftFor(variable))
  }
  const parsed = isEmptyDraft(variable, draft) ? undefined : parseDraft(variable, draft)

  // The name is renamed when the field is left or on Enter, with the
  // settings it stands for; a name that does not fit is not taken.
  const [name, setName] = useState(variable.name)
  const [seenName, setSeenName] = useState(variable.name)
  if (seenName !== variable.name) {
    setSeenName(variable.name)
    setName(variable.name)
  }
  const nameProblem = !isVariableName(name)
    ? t('chartEditor.variables.nameInvalid')
    : names.includes(name)
      ? t('chartEditor.variables.nameTaken')
      : undefined
  const commitName = () => {
    if (nameProblem === undefined && name !== variable.name) onRename(name)
  }

  const withDefault = (next: Draft) => {
    setDraft(next)
    const { default: _, ...rest } = variable
    if (isEmptyDraft(variable, next)) {
      setSeen(undefined)
      onChange(rest)
      return
    }
    const value = parseDraft(variable, next)
    if ('value' in value) {
      setSeen(value.value)
      onChange({ ...rest, default: value.value })
    }
  }

  return (
    <div className="tr-editor-rowcard tr-editor-variable">
      <TextField
        label={t('chartEditor.variables.name', { n })}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={commitName}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commitName()
          } else if (event.key === 'Escape') {
            setName(variable.name)
          }
        }}
        error={nameProblem}
        className="ui-mono-input"
        spellCheck={false}
        autoComplete="off"
      />
      <Select<VariableType>
        label={t('chartEditor.variables.type', { name: variable.name })}
        value={variable.type}
        onChange={(type) => {
          const { default: _, ...rest } = variable
          onChange({ ...rest, type })
        }}
        options={variableTypes.map((type) => ({
          value: type,
          label: t(`variables.typeName.${type}`),
        }))}
      />
      <Checkbox
        label={t('chartEditor.variables.list', { name: variable.name })}
        checked={variable.list === true}
        onCheckedChange={(list) => {
          const { default: _, list: __, ...rest } = variable
          onChange(list ? { ...rest, list } : rest)
        }}
      />
      <Checkbox
        label={t('chartEditor.variables.optional', { name: variable.name })}
        checked={variable.optional === true}
        onCheckedChange={(optional) => {
          const { default: _, optional: __, ...rest } = variable
          onChange(optional ? { ...rest, optional } : rest)
        }}
      />
      {!variable.optional && (
        <VariableInput
          variable={variable}
          label={t('chartEditor.variables.default', { name: variable.name })}
          draft={draft}
          onChange={withDefault}
          error={parsed && 'error' in parsed ? varErrorText(t, parsed.error) : error}
        />
      )}
      <IconButton
        className="tr-editor-remove-row"
        size="sm"
        icon={Trash2}
        label={t('chartEditor.variables.remove', { name: variable.name })}
        onClick={onRemove}
      />
    </div>
  )
}
