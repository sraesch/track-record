import { TextField } from '@graphite/react'
import { Plus, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExpressionField } from '../../../dsl/ExpressionField'
import type { DslNames } from '../../../dsl/syntax'
import { Button, IconButton, Select } from '../../../ui'
import { ProblemList } from '../../run/ChartRunView'
import {
  combineFunctions,
  type FieldSpec,
  nodeTypeInfo,
} from '../model/catalogue'
import {
  connectable,
  idProblem,
  inputNameProblem,
  nextInputName,
  renameMatchInput,
  renameNode,
  setInput,
  setMatchInput,
  setSetting,
  setSettings,
  settingsOf,
} from '../model/graph'
import { otherProblems, problemsAt } from '../model/problems'
import type { ChartProblem, EditorSpec, NodeShape, SpecNode } from '../model/types'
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
import { FormContext, type FormContextValue, problemText, spanProblems } from './FormContext'
import {
  AxesSetting,
  CombineSetting,
  ConditionsSetting,
  FunctionsSetting,
  ListProblems,
  MatchKeySetting,
  SortKeysSetting,
} from './listFields'
import { keyOptions, roleOptions } from './options'
import { RunFilterSetting } from './RunFilterSetting'
import { VarOr } from './VarOr'

type Props = {
  spec: EditorSpec
  node: SpecNode
  /** Shapes of the nodes from the last validation of the current spec. */
  shapes: Readonly<Record<string, NodeShape>>
  problems: readonly ChartProblem[]
  names: DslNames
  /** A changed spec; `selected` is the node to select (after a rename). */
  onChange: (spec: EditorSpec, selected?: string) => void
  onRemove: () => void
}

/**
 * The form of one node: its id, its inputs, its settings by type, and
 * removing it (ADR 0024: with the node list, the accessible way to build
 * a chart). Problems of validation are shown at their settings.
 */
export function NodeForm({ spec, node, shapes, problems, names, onChange, onRemove }: Props) {
  const { t } = useTranslation()
  const info = nodeTypeInfo(node.type)
  // What the fields offer comes from the input; a match keys by input a.
  const input =
    typeof node.input === 'string'
      ? shapes[node.input]
      : typeof node.inputs?.a === 'string'
        ? shapes[node.inputs.a]
        : undefined
  const context: FormContextValue = useMemo(
    () => ({ node: node.id, problems, input, variables: spec.variables ?? [], names }),
    [node.id, problems, input, spec.variables, names],
  )
  const settings = settingsOf(node)
  const set = (name: string, value: unknown) => onChange(setSetting(spec, node.id, name, value))
  const shownPaths = [
    'id',
    'input',
    'inputs',
    'position',
    ...info.fields.flatMap((f) =>
      f.name === 'combine'
        ? ['column', 'functions', 'expressions']
        : f.name === 'key'
          ? ['except', 'only']
          : [f.name],
    ),
  ]

  return (
    <FormContext.Provider value={context}>
      <section className="tr-editor-form" aria-labelledby={`tr-editor-form-${node.id}`}>
        <div className="tr-editor-form-head">
          <h2 id={`tr-editor-form-${node.id}`} className="title-3 ui-heading">
            {t('chartEditor.nodeTitle', { type: t(`chartEditor.types.${node.type}`), id: node.id })}
          </h2>
          <p className="ui-text ui-secondary">{t(`chartEditor.typeHelp.${node.type}`)}</p>
        </div>
        <IdField
          spec={spec}
          id={node.id}
          onRename={(next) => onChange(renameNode(spec, node.id, next), next)}
          error={problemText(problemsAt(problems, 'id'))}
        />
        {info.inputs === 'one' && (
          <InputField spec={spec} node={node} onChange={onChange} problems={problems} />
        )}
        {info.inputs === 'named' && (
          <MatchInputs spec={spec} node={node} onChange={onChange} problems={problems} />
        )}
        {info.fields.map((field) => (
          <Setting
            key={field.name}
            field={field}
            settings={settings}
            set={set}
            setAll={(change) => onChange(setSettings(spec, node.id, change))}
            problems={problems}
            input={input}
          />
        ))}
        {otherProblems(problems, shownPaths).length > 0 && (
          <div className="tr-editor-other-problems">
            <ProblemList problems={otherProblems(problems, shownPaths)} />
          </div>
        )}
        <div>
          <Button variant="danger" icon={Trash2} onClick={onRemove}>
            {t('chartEditor.removeNode', { id: node.id })}
          </Button>
        </div>
      </section>
    </FormContext.Provider>
  )
}

/** The id of the node, renamed when the field is left or on Enter. */
function IdField({
  spec,
  id,
  onRename,
  error,
}: {
  spec: EditorSpec
  id: string
  onRename: (next: string) => void
  error?: string
}) {
  const { t } = useTranslation()
  // The form is made again for another node (its key), so the text
  // starts from the id.
  const [text, setText] = useState(id)
  const problem = idProblem(spec, id, text)
  const commit = () => {
    if (problem === undefined && text !== id) onRename(text)
  }
  return (
    <TextField
      label={t('chartEditor.id')}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        } else if (event.key === 'Escape') {
          setText(id)
        }
      }}
      error={problem ? t(`chartEditor.idProblem.${problem}`) : error}
      help={t('chartEditor.idHelp')}
      className="ui-mono-input"
      spellCheck={false}
      autoComplete="off"
    />
  )
}

/** The nodes a node can read: no cycle, no visualization. */
function candidates(spec: EditorSpec, node: SpecNode, current: string | undefined) {
  return spec.nodes.filter(
    (n) => n.id === current || connectable(spec, n.id, node.id),
  )
}

function InputField({
  spec,
  node,
  onChange,
  problems,
}: {
  spec: EditorSpec
  node: SpecNode
  onChange: (spec: EditorSpec) => void
  problems: readonly ChartProblem[]
}) {
  const { t } = useTranslation()
  const current = typeof node.input === 'string' ? node.input : ''
  return (
    <Select<string>
      label={t('chartEditor.input')}
      value={current}
      onChange={(next) => onChange(setInput(spec, node.id, next === '' ? undefined : next))}
      options={[
        { value: '', label: t('chartEditor.noInput') },
        ...candidates(spec, node, current).map((n) => ({
          value: n.id,
          label: t('chartEditor.nodeOption', { id: n.id, type: t(`chartEditor.types.${n.type}`) }),
        })),
      ]}
      help={problemText(problemsAt(problems, 'input')) ?? t('chartEditor.inputHelp')}
    />
  )
}

/** The named inputs of a match: `a` is the frames that get partners. */
function MatchInputs({
  spec,
  node,
  onChange,
  problems,
}: {
  spec: EditorSpec
  node: SpecNode
  onChange: (spec: EditorSpec) => void
  problems: readonly ChartProblem[]
}) {
  const { t } = useTranslation()
  const inputs = node.inputs ?? {}
  const names = Object.keys(inputs).sort((a, b) => (a === 'a' ? -1 : b === 'a' ? 1 : a.localeCompare(b)))
  if (!names.includes('a')) names.unshift('a')
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label">{t('chartEditor.inputs')}</legend>
      <ListProblems problems={problems} path="inputs" />
      <p className="ui-text ui-secondary">{t('chartEditor.inputsHelp')}</p>
      {names.map((name) => (
        <div key={name} className="tr-editor-rowcard">
          {name === 'a' ? (
            <TextField
              label={t('chartEditor.inputName', { name: 'a' })}
              value="a"
              disabled
              className="ui-mono-input"
            />
          ) : (
            <InputNameField
              names={names}
              name={name}
              onRename={(next) => onChange(renameMatchInput(spec, node.id, name, next))}
            />
          )}
          <Select<string>
            label={t('chartEditor.inputNode', { name })}
            value={inputs[name] ?? ''}
            onChange={(next) =>
              onChange(setMatchInput(spec, node.id, name, next === '' ? undefined : next))
            }
            options={[
              { value: '', label: t('chartEditor.noInput') },
              ...candidates(spec, node, inputs[name]).map((n) => ({
                value: n.id,
                label: t('chartEditor.nodeOption', { id: n.id, type: t(`chartEditor.types.${n.type}`) }),
              })),
            ]}
            help={problemText(problemsAt(problems, `inputs.${name}`))}
          />
          {name !== 'a' && (
            <IconButton
              className="tr-editor-remove-row"
              size="sm"
              icon={X}
              label={t('chartEditor.removeInput', { name })}
              onClick={() => onChange(setMatchInput(spec, node.id, name, undefined))}
            />
          )}
        </div>
      ))}
      <div>
        <Button
          size="sm"
          icon={Plus}
          onClick={() => {
            const next = nextInputName(names)
            const other = candidates(spec, node, undefined).find(
              (n) => !Object.values(inputs).includes(n.id),
            )
            if (other) onChange(setMatchInput(spec, node.id, next, other.id))
          }}
          disabled={candidates(spec, node, undefined).every((n) => Object.values(inputs).includes(n.id))}
        >
          {t('chartEditor.addInput')}
        </Button>
      </div>
    </fieldset>
  )
}

function InputNameField({
  names,
  name,
  onRename,
}: {
  names: readonly string[]
  name: string
  onRename: (next: string) => void
}) {
  const { t } = useTranslation()
  // A renamed input is another row (its key), so the text starts anew.
  const [text, setText] = useState(name)
  const problem = inputNameProblem(names, text, name)
  const commit = () => {
    if (problem === undefined && text !== name) onRename(text)
  }
  return (
    <TextField
      label={t('chartEditor.inputName', { name })}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        }
      }}
      error={problem ? t(`chartEditor.inputNameProblem.${problem}`) : undefined}
      className="ui-mono-input"
      spellCheck={false}
      autoComplete="off"
    />
  )
}

/** One setting, by the kind of its field, with a variable where it takes one. */
function Setting({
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
      literal = <RunFilterSetting label={label} value={value} onChange={onChange} />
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
      literal = <LevelsSetting label={label} value={value} onChange={onChange} error={error} />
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
      return <AxesSetting value={value} onChange={onChange} roles={kind.roles} />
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
            names={mode === 'attributes' ? { ...names, attributes: input?.attributes ?? [] } : names}
            mode={mode}
            helperText={problemText(own) ?? help}
            invalid={own.length > 0}
          />
        )
      }}
    </FormContext.Consumer>
  )
}
