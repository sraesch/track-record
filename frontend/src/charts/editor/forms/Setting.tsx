// One setting of a node, by the kind of its field (docs/rest/chart-spec.md,
// "Format 1"), with a variable where it takes one. Used by the form of a node
// and by the dialog that a node on the canvas opens for a setting.
import { useTranslation } from 'react-i18next'
import { ExpressionField } from '../../../dsl/ExpressionField'
import { HelpLink } from '../../../help/HelpLink'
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

  let literal
  switch (kind.kind) {
    case 'metric':
      literal = <MetricSetting label={label} value={value} onChange={onChange} />
      break
    case 'runFilter':
      literal = (
        <RunFilterSetting
          label={label}
          value={value}
          onChange={onChange}
          help={<HelpLink topic="sourceRunFilter" subject={label} newTab />}
        />
      )
      break
    case 'text':
      literal = (
        <TextSetting label={label} value={value} onChange={onChange} error={error} required={field.required} />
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
          required
          mono
        />
      )
      break
    case 'boolean':
      literal = <BooleanSetting label={label} value={value} onChange={onChange} error={error} />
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
        />
      )
      break
    case 'choice':
      literal = (
        <ChoiceSetting label={label} value={value} onChange={onChange} error={error} options={kind.options} />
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
          panelsOnly={kind.panelsOnly}
        />
      )
      break
    case 'flattenLevels':
      literal = <FlattenLevelsSetting label={label} value={value} onChange={onChange} error={error} />
      break
    case 'conditions':
      return <ConditionsSetting label={label} value={value} onChange={onChange} path={name} />
    case 'sortKeys':
      return <SortKeysSetting label={label} value={value} onChange={onChange} path={name} />
    case 'functions':
      return (
        <FunctionsSetting label={label} value={value} onChange={onChange} path={name} allowed={kind.allowed} />
      )
    case 'expression':
      literal = <DeriveExpression label={label} value={value} onChange={onChange} />
      break
    case 'combine':
      return <CombineSetting settings={settings} onChange={(next) => setAll(() => next)} allowed={combineFunctions} />
    case 'matchKey':
      return (
        <MatchKeySetting
          settings={settings}
          onChange={(next) => setAll(() => next)}
        />
      )
    case 'axes':
      return (
        <AxesSetting value={value} onChange={onChange} roles={kind.roles} categories={kind.categories} />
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
}: {
  label: string
  value: unknown
  onChange: (value: unknown) => void
}) {
  const { t } = useTranslation()
  const text = typeof value === 'string' ? value : ''
  return (
    <ContextExpression label={label} text={text} onChange={onChange} path="metric" mode="metric" help={t('chartEditor.metricHelp')} />
  )
}

/** The expression of a derive: numeric attributes of the input (`param.width`). */
function DeriveExpression({
  label,
  value,
  onChange,
}: {
  label: string
  value: unknown
  onChange: (value: unknown) => void
}) {
  const { t } = useTranslation()
  const text = typeof value === 'string' ? value : ''
  return (
    <ContextExpression
      label={label}
      text={text}
      onChange={onChange}
      path="expression"
      mode="attributes"
      help={t('chartEditor.deriveHelp')}
    />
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
