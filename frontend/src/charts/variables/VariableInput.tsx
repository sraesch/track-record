import type { TFunction } from 'i18next'
import { Checkbox, TextField } from '@graphite/react'
import { X } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  useAssetNames,
  useBranches,
  useBuildConfigs,
  useClientDeviceNames,
  useCommits,
  useMetricNames,
  useScenarioNames,
  useSuiteNames,
  useSutTags,
} from '../../api/lookups'
import { useDerivedMetrics } from '../../derived/queries'
import {
  Button,
  IconButton,
  MultiSelect,
  Select,
  SuggestField,
  TagField,
  type TagFieldProps,
  TextArea,
} from '../../ui'
import {
  type Lookup,
  type RunFilterField,
  runFilterField,
  runFilterFields,
  type runStatuses,
  type runTriggers,
  type validities,
} from './runFilterFields'
import { fieldLabel } from './errors'
import { type Draft, metricSuggestions, toRfc3339, type Variable } from './variables'

type Props = {
  variable: Variable
  draft: Draft
  onChange: (draft: Draft) => void
  /** Why the draft is not a value, in words. */
  error?: string
  /** The variable has no default: the chart needs a value. */
  required?: boolean
  /** The label; the name of the variable by default. */
  label?: string
}

/** The input for the value of one variable, by its type (ADR 0022). */
export function VariableInput({
  variable,
  draft,
  onChange,
  error,
  required,
  label = variable.name,
}: Props) {
  const { t } = useTranslation()
  const help =
    error ??
    (variable.list
      ? t('variables.listOf', { type: t(`variables.typeName.${variable.type}`) })
      : t(`variables.type.${variable.type}`))
  const text = typeof draft === 'string' ? draft : ''
  const items = Array.isArray(draft) ? draft : []

  if (variable.list && variable.type === 'run_filter') {
    return (
      <TextArea
        label={label}
        value={items.join('\n')}
        // Blank lines stay while typing; they are not filters.
        onChange={(event) => onChange(event.target.value.split('\n'))}
        help={t('variables.filterListHelp')}
        error={error}
        rows={3}
        spellCheck={false}
        className="ui-mono-input"
        required={required}
      />
    )
  }
  if (variable.list) {
    return (
      <ListInput
        label={label}
        values={items}
        onChange={onChange}
        help={help}
        invalid={error !== undefined}
        required={required}
        mono={variable.type !== 'text'}
      />
    )
  }
  switch (variable.type) {
    case 'boolean':
      return (
        <BooleanInput
          label={label}
          checked={text === 'true'}
          onChange={(checked) => onChange(checked ? 'true' : 'false')}
          error={error}
        />
      )
    case 'time':
      return (
        <TimeInput
          label={label}
          value={text}
          onChange={onChange}
          help={help}
          error={error}
          required={required}
        />
      )
    case 'metric':
      return (
        <MetricInput
          label={label}
          value={text}
          onChange={onChange}
          help={help}
          error={error}
          required={required}
        />
      )
    case 'run_filter':
      return (
        <RunFilterInput
          label={label}
          draft={typeof draft === 'object' && !Array.isArray(draft) ? draft : {}}
          raw={typeof draft === 'string' ? draft : undefined}
          onChange={onChange}
          error={error}
        />
      )
    default:
      return (
        <TextField
          label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          help={error ? undefined : help}
          error={error}
          required={required}
          numeric={variable.type === 'number'}
          inputMode={variable.type === 'number' ? 'decimal' : undefined}
          className={variable.type === 'attribute' ? 'ui-mono-input' : undefined}
          spellCheck={false}
          autoComplete="off"
        />
      )
  }
}

/** A time in RFC 3339 as the browser's local `datetime-local` value. */
function toLocalInput(value: string): string {
  const date = new Date(value)
  if (value === '' || Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  )
}

type FieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  help?: string
  error?: string
  required?: boolean
}

/** A time, typed in local time and kept in RFC 3339. */
function TimeInput({ label, value, onChange, help, error, required }: FieldProps) {
  return (
    <TextField
      label={label}
      type="datetime-local"
      step={1}
      value={toLocalInput(value)}
      onChange={(event) => {
        const local = event.target.value
        const date = new Date(local)
        onChange(
          local === '' || Number.isNaN(date.getTime()) ? '' : toRfc3339(date),
        )
      }}
      help={error ? undefined : help}
      error={error}
      required={required}
    />
  )
}

/** A metric expression, with the names of metrics and derived metrics. */
function MetricInput({ label, value, onChange, help, error, required }: FieldProps) {
  const metrics = useMetricNames()
  const derived = useDerivedMetrics()
  const options = useMemo(
    () =>
      metricSuggestions(
        metrics.data ?? [],
        (derived.data ?? []).map((d) => d.name),
      ),
    [metrics.data, derived.data],
  )
  return (
    <SuggestField
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      loading={metrics.isPending || derived.isPending}
      help={error ?? help}
      invalid={error !== undefined}
      required={required}
      mono
    />
  )
}

// The suggestions of each lookup. A field always has the same lookup, so
// each input calls the same hook on every render.
const lookups: Record<Lookup, () => { data?: string[] }> = {
  suites: useSuiteNames,
  commits: useCommits,
  branches: useBranches,
  sutTags: useSutTags,
  buildConfigs: useBuildConfigs,
  devices: useClientDeviceNames,
  scenarios: useScenarioNames,
  assets: useAssetNames,
  metrics: useMetricNames,
}

const useNoLookup = (): { data?: string[] } => ({})

type FilterProps = {
  label: string
  draft: Record<string, string | string[]>
  onChange: (draft: Record<string, string | string[]>) => void
  error?: string
  /** A value from the URL that is not a filter, shown until cleared. */
  raw?: string
}

/** A yes-or-no; a value from the URL that is neither shows its error. */
function BooleanInput({
  label,
  checked,
  onChange,
  error,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  error: string | undefined
}) {
  const errorId = useId()
  return (
    <div>
      <Checkbox
        label={label}
        checked={checked}
        onCheckedChange={onChange}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <p id={errorId} className="ui-text tr-variables-error">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * A run filter: the fields it sets, one input each, and a field to add
 * another. A field the app does not know is shown so that it can be
 * removed; the filter does not apply until it is.
 */
function RunFilterInput({ label, draft, onChange, error, raw }: FilterProps) {
  const { t } = useTranslation()
  const errorId = useId()
  const used = Object.keys(draft)
  const free = runFilterFields.filter((f) => !used.includes(f.name))
  const set = (name: string, value: string | string[]) =>
    onChange({ ...draft, [name]: value })
  const remove = (name: string) => {
    const next = { ...draft }
    delete next[name]
    onChange(next)
  }
  return (
    <fieldset
      className="tr-variables-filter"
      aria-describedby={error ? errorId : undefined}
    >
      <legend className="g-label">{label}</legend>
      {raw !== undefined ? (
        <div className="tr-variables-filter-row">
          <code className="ui-grow tr-variables-raw">{raw}</code>
          <Button size="sm" onClick={() => onChange({})}>
            {t('variables.clearFilter')}
          </Button>
        </div>
      ) : (
        <>
          {used.length === 0 && (
            <p className="ui-text ui-secondary">{t('variables.filterEmpty')}</p>
          )}
          {used.map((name) => {
            const field = runFilterField(name)
            return (
              <div key={name} className="tr-variables-filter-row">
                {field ? (
                  <FilterFieldInput
                    field={field}
                    value={draft[name] ?? ''}
                    onChange={(value) => set(name, value)}
                  />
                ) : (
                  <TextField
                    label={name}
                    value={String(draft[name])}
                    onChange={(event) => set(name, event.target.value)}
                    className="ui-grow"
                  />
                )}
                <IconButton
                  icon={X}
                  size="sm"
                  label={t('variables.removeField', { field: fieldLabel(t, name) })}
                  onClick={() => remove(name)}
                />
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
        </>
      )}
      {error && (
        <p id={errorId} className="ui-text tr-variables-error">
          {error}
        </p>
      )}
    </fieldset>
  )
}

export function FilterFieldInput({
  field,
  value,
  onChange,
}: {
  field: RunFilterField
  value: string | string[]
  onChange: (value: string | string[]) => void
}) {
  const { t } = useTranslation()
  const useOptions = field.lookup ? lookups[field.lookup] : useNoLookup
  const options = useOptions().data ?? []
  const label = fieldLabel(t, field.name)
  const items = Array.isArray(value) ? value : value === '' ? [] : [value]
  const text = Array.isArray(value) ? (value[0] ?? '') : value
  if (field.options && field.list) {
    return (
      <MultiSelect<string>
        label={label}
        value={items}
        onChange={onChange}
        options={field.options.map((o) => ({ value: o, label: optionLabel(t, field.name, o) }))}
        className="ui-grow"
      />
    )
  }
  if (field.options) {
    return (
      <Select<string>
        label={label}
        value={text}
        onChange={onChange}
        options={field.options.map((o) => ({ value: o, label: optionLabel(t, field.name, o) }))}
        className="ui-grow"
      />
    )
  }
  if (field.list) {
    return (
      <ListInput
        label={label}
        values={items}
        onChange={onChange}
        mono
        className="ui-grow"
      />
    )
  }
  if (field.type === 'time') {
    return (
      <TimeInput
        label={label}
        value={text}
        onChange={onChange}
      />
    )
  }
  if (field.type === 'number') {
    return (
      <TextField
        label={label}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        numeric
        inputMode="numeric"
        className="ui-grow"
      />
    )
  }
  return (
    <SuggestField
      label={label}
      value={text}
      onChange={onChange}
      options={options}
      mono
      className="ui-grow"
    />
  )
}

/** The label of a value of an enumeration of the run filter. */
function optionLabel(t: TFunction, field: string, value: string): string {
  switch (field) {
    case 'status':
      return t(`runs.status.${value as (typeof runStatuses)[number]}`)
    case 'triggered_by':
      return t(`runs.trigger.${value as (typeof runTriggers)[number]}`)
    case 'validity':
      return t(`runs.validity.${value as (typeof validities)[number]}`)
    default:
      return value
  }
}

/**
 * Several values as chips. Text typed but not yet added with Enter is
 * added when the field loses the focus, so Apply or Save, which take the
 * focus, do not lose it.
 */
function ListInput({
  values,
  onChange,
  ...field
}: Omit<TagFieldProps, 'inputValue' | 'onInputChange'>) {
  const [text, setText] = useState('')
  const commit = () => {
    const added = text.trim()
    if (added === '') return
    if (!values.includes(added)) onChange([...values, added])
    setText('')
  }
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- focus leaving the field, not a control of its own
    <div className={field.className} onBlur={commit}>
      <TagField
        {...field}
        values={values}
        onChange={onChange}
        inputValue={text}
        onInputChange={setText}
      />
    </div>
  )
}
