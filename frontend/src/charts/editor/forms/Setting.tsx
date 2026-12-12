// One setting of a node, by the kind of its field (docs/rest/chart-spec.md,
// "Format 1"), with a variable where it takes one. Used by the form of a node
// and by the dialog that a node on the canvas opens for a setting.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ExpressionField } from '../../../dsl/ExpressionField'
import { combineFunctions, type FieldSpec } from '../model/catalogue'
import { problemsAt } from '../model/problems'
import type { ChartProblem, NodeShape } from '../model/types'
import {
  AttrListSetting,
  BooleanSetting,
  ChoiceSetting,
  FlattenLevelsSetting,
  LevelsSetting,
  NameSetting,
  NumberSetting,
  TextSetting,
} from './fields'
import { FormContext, problemText, spanProblems } from './FormContext'
import {
  AxesSetting,
  CombineSetting,
  ConditionsSetting,
  FunctionsSetting,
  MatchKeySetting,
  SortKeysSetting,
} from './listFields'
import { keyOptions, numericAttributes, roleOptions } from './options'
import { RunFilterSetting } from './RunFilterSetting'
import { WithHelp } from './SettingHelp'
import { useSettingHelp } from './useSettingHelp'
import { VarOr } from './VarOr'

/** One setting, by the kind of its field, with a variable where it takes one. */
export function Setting({
  field,
  settings,
  set,
  setAll,
  problems,
  input,
}: {
  field: FieldSpec
  settings: Record<string, unknown>
  set: (name: string, value: unknown) => void
  setAll: (change: (settings: Record<string, unknown>) => Record<string, unknown>) => void
  problems: readonly ChartProblem[]
  input: NodeShape | undefined
}) {
  const { t } = useTranslation()
  const { name } = field
  const label = t(`chartEditor.settings.${name}`)
  const value = settings[name]
  const onChange = (next: unknown) => set(name, next)
  const fieldProblems = problemsAt(problems, name)
  const error = problemText(fieldProblems)
  const kind = field.field
  // The section of the node's help page on the setting (forms/help.ts).
  const helpLink = useSettingHelp(name, label)

  let literal
  switch (kind.kind) {
    case 'metric':
      literal = <MetricSetting label={label} value={value} onChange={onChange} helpLink={helpLink} />
      break
    case 'runFilter':
      literal = (
        <RunFilterSetting
          label={label}
          value={value}
          onChange={onChange}
          help={helpLink}
        />
      )
      break
    case 'text':
      literal = (
        <TextSetting
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          required={field.required}
          helpLink={helpLink}
        />
      )
      break
    case 'identifier':
      literal = (
        <TextSetting
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          help={t('chartEditor.deriveNameHelp')}
          helpLink={helpLink}
          required
          mono
        />
      )
      break
    case 'boolean':
      literal = (
        <BooleanSetting label={label} value={value} onChange={onChange} error={error} helpLink={helpLink} />
      )
      break
    case 'number':
      literal = (
        <NumberSetting
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          integer={kind.integer}
          min={kind.min}
          max={kind.max}
          fallback={kind.default}
          helpLink={helpLink}
        />
      )
      break
    case 'choice':
      literal = (
        <ChoiceSetting
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          options={kind.options}
          helpLink={helpLink}
        />
      )
      break
    case 'role':
      literal = (
        <NameSetting
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          required={field.required}
          options={roleOptions(input, kind.accepts)}
          help={name === 'column' ? t('chartEditor.columnHelp') : undefined}
          helpLink={helpLink}
        />
      )
      break
    case 'attrList':
      literal = (
        <AttrListSetting
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          options={keyOptions(input, kind.columns)}
          helpLink={helpLink}
        />
      )
      break
    case 'levels':
      literal = (
        <LevelsSetting
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          helpLink={helpLink}
          panelsOnly={kind.panelsOnly}
        />
      )
      break
    case 'flattenLevels':
      literal = (
        <FlattenLevelsSetting label={label} value={value} onChange={onChange} error={error} helpLink={helpLink} />
      )
      break
    case 'conditions':
      return (
        <ConditionsSetting label={label} value={value} onChange={onChange} path={name} helpLink={helpLink} />
      )
    case 'sortKeys':
      return (
        <SortKeysSetting label={label} value={value} onChange={onChange} path={name} helpLink={helpLink} />
      )
    case 'functions':
      return (
        <FunctionsSetting
          label={label}
          value={value}
          onChange={onChange}
          path={name}
          allowed={kind.allowed}
          helpLink={helpLink}
        />
      )
    case 'expression':
      literal = <DeriveExpression label={label} value={value} onChange={onChange} helpLink={helpLink} />
      break
    case 'combine':
      return <CombineSetting settings={settings} onChange={(next) => setAll(() => next)} allowed={combineFunctions} />
    case 'matchKey':
      return (
        <MatchKeySetting settings={settings} onChange={(next) => setAll(() => next)} helpLink={helpLink} />
      )
    case 'axes':
      return (
        <AxesSetting value={value} onChange={onChange} roles={kind.roles} categories={kind.categories} helpLink={helpLink} />
      )
  }

  if (!field.variable) return literal
  return (
    <VarOr
      label={label}
      expect={field.variable}
      value={value}
      onChange={onChange}
      empty={field.required ? emptyOf(kind.kind) : undefined}
      error={error}
      inline={kind.kind === 'boolean'}
      helpLink={helpLink}
    >
      {literal}
    </VarOr>
  )
}

const emptyOf = (kind: FieldSpec['field']['kind']): unknown =>
  kind === 'attrList' ? [] : kind === 'runFilter' ? {} : ''

/** The metric expression of a source (FR-17a), with metric names to complete. */
function MetricSetting({
  label,
  value,
  onChange,
  helpLink,
}: {
  label: string
  value: unknown
  onChange: (value: unknown) => void
  helpLink: ReactNode
}) {
  const { t } = useTranslation()
  const text = typeof value === 'string' ? value : ''
  return (
    <WithHelp link={helpLink}>
      <ContextExpression
        label={label}
        text={text}
        onChange={onChange}
        path="metric"
        mode="metric"
        help={t('chartEditor.metricHelp')}
      />
    </WithHelp>
  )
}

/** The expression of a derive: numeric attributes of the input (`param.width`). */
function DeriveExpression({
  label,
  value,
  onChange,
  helpLink,
}: {
  label: string
  value: unknown
  onChange: (value: unknown) => void
  helpLink: ReactNode
}) {
  const { t } = useTranslation()
  const text = typeof value === 'string' ? value : ''
  return (
    <WithHelp link={helpLink}>
      <ContextExpression
        label={label}
        text={text}
        onChange={onChange}
        path="expression"
        mode="attributes"
        help={t('chartEditor.deriveHelp')}
      />
    </WithHelp>
  )
}

function ContextExpression({
  label,
  text,
  onChange,
  path,
  mode,
  help,
}: {
  label: string
  text: string
  onChange: (value: unknown) => void
  path: string
  mode: 'metric' | 'attributes'
  help: string
}) {
  return (
    <FormContext.Consumer>
      {({ problems, names, input }) => {
        const own = problemsAt(problems, path)
        return (
          <ExpressionField
            label={label}
            value={text}
            onChange={onChange}
            problems={spanProblems(text, own)}
            names={
              mode === 'attributes'
                ? { ...names, attributes: numericAttributes(input?.attributes ?? [], names.parameters) }
                : names
            }
            mode={mode}
            helperText={problemText(own) ?? help}
            invalid={own.length > 0}
          />
        )
      }}
    </FormContext.Consumer>
  )
}
