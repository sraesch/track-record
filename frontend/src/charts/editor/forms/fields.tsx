// The fields of single settings (docs/rest/chart-spec.md, "Format 1"). Each
// takes the value as the spec holds it and gives back the new one; `undefined`
// leaves an optional setting out.
import { Checkbox, TextField } from '@graphite/react'
import { type KeyboardEvent, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatNumber } from '../../../format'
import { Chip, IconButton, Select, SuggestField } from '../../../ui'
import { Plus } from 'lucide-react'
import type { ChoiceOption } from '../model/catalogue'
import { isVar, type Var } from '../model/types'
import { useFormContext } from './FormContext'
import { levelOptions, numberProblem, variablesFor } from './options'
import { WithHelp } from './SettingHelp'

type FieldProps<T> = {
  label: string
  value: T
  onChange: (value: T) => void
  error?: string
  help?: string
  required?: boolean
  /** A link to the help next to the label (`useSettingHelp`). */
  helpLink?: ReactNode
}

/**
 * A number. The text is kept while it is typed; the setting gets a number
 * once the text is one, and is left out when it is empty.
 */
export function NumberSetting({
  label,
  value,
  onChange,
  error,
  help,
  helpLink,
  integer,
  min,
  max,
  fallback,
}: FieldProps<unknown> & {
  integer?: boolean
  min?: number
  max?: number
  /** The value the server takes when the setting is left out. */
  fallback?: number
}) {
  const { t } = useTranslation()
  const shown = typeof value === 'number' ? String(value) : ''
  const [text, setText] = useState(shown)
  // A value set from outside (JSON, a variable switched off) replaces the
  // text; one that the text already reads as (`1.0` for 1) keeps it.
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    if (!(text.trim() !== '' && Number(text) === value)) setText(shown)
  }
  const parsed = text.trim() === '' ? undefined : Number(text)
  const bad =
    parsed !== undefined &&
    (!Number.isFinite(parsed) ||
      (integer && !Number.isInteger(parsed)) ||
      (min !== undefined && parsed < min) ||
      (max !== undefined && parsed > max))
  return (
    <WithHelp link={helpLink}>
      <TextField
        label={label}
        value={text}
        onChange={(event) => {
          const next = event.target.value
          setText(next)
          const n = next.trim() === '' ? undefined : Number(next)
          if (n === undefined) onChange(undefined)
          else if (Number.isFinite(n)) onChange(n)
        }}
        numeric
        inputMode="decimal"
        {...(fallback !== undefined
          ? { placeholder: t('chartEditor.defaultChoice', { value: formatNumber(fallback) }) }
          : {})}
        help={help}
        error={bad ? numberProblem(t, { integer, min, max }) : error}
        autoComplete="off"
      />
    </WithHelp>
  )
}

/** A text, e.g. a unit; empty leaves it out. */
export function TextSetting({
  label,
  value,
  onChange,
  error,
  help,
  required,
  mono,
  helpLink,
}: FieldProps<unknown> & { mono?: boolean }) {
  return (
    <WithHelp link={helpLink}>
      <TextField
        label={label}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) =>
          onChange(event.target.value === '' && !required ? undefined : event.target.value)
        }
        help={help}
        error={error}
        required={required}
        className={mono ? 'ui-mono-input' : undefined}
        spellCheck={false}
        autoComplete="off"
      />
    </WithHelp>
  )
}

/** A yes or no; no leaves it out (false is the default of every one). */
export function BooleanSetting({ label, value, onChange, error, helpLink }: FieldProps<unknown>) {
  return (
    <div>
      <div className="tr-editor-legend">
        <Checkbox
          label={label}
          checked={value === true}
          onCheckedChange={(checked) => onChange(checked ? true : undefined)}
        />
        {helpLink}
      </div>
      {error && <p className="ui-text tr-editor-error">{error}</p>}
    </div>
  )
}

/** One of fixed values; the default leaves it out. */
export function ChoiceSetting({
  label,
  value,
  onChange,
  error,
  options,
  helpLink,
}: FieldProps<unknown> & { options: readonly ChoiceOption[] }) {
  const { t } = useTranslation()
  const current = typeof value === 'string' ? value : ''
  return (
    <WithHelp link={helpLink}>
      <Select<string>
        label={label}
        value={current}
        onChange={(next) => onChange(next === '' ? undefined : next)}
        options={[
          { value: '', label: t('chartEditor.defaultChoice', { value: t(`chartEditor.options.${options[0] as ChoiceOption}`) }) },
          ...options.map((o) => ({ value: o, label: t(`chartEditor.options.${o}`) })),
          // A value the editor does not know is kept, so that it can be changed.
          ...(current !== '' && !(options as readonly string[]).includes(current)
            ? [{ value: current, label: current }]
            : []),
        ]}
        error={error}
      />
    </WithHelp>
  )
}

/** A column or attribute, typed or picked from what the input has. */
export function NameSetting({
  label,
  value,
  onChange,
  error,
  help,
  required,
  options,
  helpLink,
}: FieldProps<unknown> & { options: readonly string[] }) {
  return (
    <WithHelp link={helpLink}>
      <SuggestField
        label={label}
        value={typeof value === 'string' ? value : ''}
        onChange={(text) => onChange(text === '' && !required ? undefined : text)}
        options={options}
        help={error ?? help}
        invalid={error !== undefined}
        required={required}
        mono
      />
    </WithHelp>
  )
}

/**
 * A list of attributes (and, for a table, columns): chips, and a field to
 * add one, typed or picked. An entry can be a variable that stands for a
 * list of attributes (`{"var": "along"}`).
 */
export function AttrListSetting({
  label,
  value,
  onChange,
  error,
  help,
  helpLink,
  options,
}: FieldProps<unknown> & { options: readonly string[] }) {
  const { t } = useTranslation()
  const { variables } = useFormContext()
  const items: (string | Var)[] = Array.isArray(value)
    ? (value as unknown[]).filter((v): v is string | Var => typeof v === 'string' || isVar(v))
    : []
  const [text, setText] = useState('')
  const listVars = variablesFor(variables, { type: 'attribute', list: true })
  const add = (entry: string | Var) => {
    if (typeof entry === 'string') {
      const name = entry.trim()
      if (name === '') return
      // A name already in the list is not added twice; the field is cleared.
      if (!items.includes(name)) onChange([...items, name])
    } else {
      onChange([...items, entry])
    }
    setText('')
  }
  const remove = (index: number) => onChange(items.filter((_, i) => i !== index))
  const entryLabel = (entry: string | Var) =>
    typeof entry === 'string' ? entry : t('chartEditor.variableEntry', { name: entry.var })
  const onKey = (event: KeyboardEvent) => {
    // Enter without a picked option adds the typed text.
    if (event.key === 'Enter' && !event.defaultPrevented) {
      event.preventDefault()
      add(text)
    }
  }
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label tr-editor-legend">
        {label}
        {helpLink}
      </legend>
      {items.length > 0 ? (
        <div className="tr-editor-chips">
          {items.map((entry, index) => (
            <Chip
              key={`${index}:${entryLabel(entry)}`}
              mono={typeof entry === 'string'}
              tone={typeof entry === 'string' ? 'neutral' : 'accent'}
              onRemove={() => remove(index)}
              removeLabel={t('chartEditor.removeEntry', { entry: entryLabel(entry), setting: label })}
            >
              {entryLabel(entry)}
            </Chip>
          ))}
        </div>
      ) : (
        <p className="ui-text ui-secondary">{t('chartEditor.emptyList')}</p>
      )}
      <div className="tr-editor-row">
        {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- Enter of the field inside */}
        <div className="ui-grow" onKeyDown={onKey}>
          <SuggestField
            label={t('chartEditor.addTo', { setting: label })}
            value={text}
            onChange={setText}
            onSelect={(option) => add(option)}
            options={options.filter((o) => !items.includes(o))}
            help={error ?? help}
            invalid={error !== undefined}
            mono
          />
        </div>
        <IconButton
          icon={Plus}
          label={t('chartEditor.addEntry', { setting: label })}
          onClick={() => add(text)}
          disabled={text.trim() === ''}
        />
      </div>
      {listVars.length > 0 && (
        <Select<string>
          label={t('chartEditor.addVariableTo', { setting: label })}
          value=""
          onChange={(name) => name && add({ var: name })}
          options={[
            { value: '', label: t('chartEditor.chooseVariable') },
            ...listVars.map((v) => ({ value: v.name, label: v.name })),
          ]}
        />
      )}
    </fieldset>
  )
}


/** Which group levels become panels and colors, outermost first. */
export function LevelsSetting({
  label,
  value,
  onChange,
  error,
  helpLink,
  panelsOnly,
}: FieldProps<unknown> & { panelsOnly?: boolean | undefined }) {
  const { t } = useTranslation()
  const { current, choices } = levelOptions(value, panelsOnly)
  return (
    <WithHelp link={helpLink}>
      <Select<string>
        label={label}
        value={current}
        onChange={(next) =>
          onChange(
            next === '' ? undefined : next === 'none' ? [] : next.split(','),
          )
        }
        options={[
          {
            value: '',
            label: t(panelsOnly ? 'chartEditor.levels.defaultPanel' : 'chartEditor.levels.default'),
          },
          ...choices.map((c) => ({ value: c, label: t(`chartEditor.levels.${c}`) })),
        ]}
        help={t('chartEditor.levels.help')}
        error={error}
      />
    </WithHelp>
  )
}

/** How many levels a flatten removes: a number or all. */
export function FlattenLevelsSetting({ label, value, onChange, error, helpLink }: FieldProps<unknown>) {
  const { t } = useTranslation()
  const all = value === 'all'
  return (
    <div className="tr-editor-row">
      <div className="ui-grow">
        {all ? (
          <WithHelp link={helpLink}>
            <TextField label={label} value={t('chartEditor.allLevels')} disabled />
          </WithHelp>
        ) : (
          <NumberSetting
            label={label}
            value={value}
            onChange={onChange}
            integer
            min={1}
            error={error}
            help={t('chartEditor.flattenHelp')}
            helpLink={helpLink}
          />
        )}
      </div>
      <Checkbox
        label={t('chartEditor.allLevels')}
        checked={all}
        onCheckedChange={(checked) => onChange(checked ? 'all' : undefined)}
      />
    </div>
  )
}
