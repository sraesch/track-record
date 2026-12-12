// The body of a node on the canvas (FR-23, ADR 0024), laid out like the
// nodes of a shader editor: a row per input with its connection point,
// the required settings, and the optional ones in sections that open and
// close. Simple settings are edited in the node; the others show a
// summary that opens them in a dialog. A connected input has a button
// that disconnects it (an extra input of a match goes with it). The form of the node in the
// inspector stays the accessible way to edit all of it.
import { ChevronRight, Layers, LoaderCircle, SquarePen, Unplug, Variable } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatNumber } from '../../../format'
import { problemText } from '../forms/FormContext'
import {
  inputShape,
  levelOptions,
  numberProblem,
  roleOptions,
  variablesFor,
} from '../forms/options'
import {
  type ChoiceOption,
  editedInNode,
  type FieldSpec,
  nodeLayout,
  nodeTypeInfo,
  type Section,
} from '../model/catalogue'
import { findNode, setInput, setMatchInput, setSetting, settingsOf } from '../model/graph'
import { problemsAt } from '../model/problems'
import { type ChartProblem, isVar, type NodeShape, type SpecNode } from '../model/types'
import { useNodeEditing } from './nodeEditingContext'
import { isSet, settingPaths, summarize } from './summary'
import { useSourceFrames } from './useSourceFrames'

/** A new input of a match, connected on its last row. */
export const newInput = '__new'

type Props = {
  id: string
  /** The connection point of an input (`name` of a match input, `newInput`). */
  handle?: (name?: string) => ReactNode
  /** The connection point of the output, shown on the output row of a source. */
  outputHandle?: ReactNode
}

/** Problems of the node that a setting shows. */
function fieldProblems(problems: readonly ChartProblem[], field: FieldSpec) {
  return settingPaths(field).flatMap((path) => problemsAt(problems, path))
}

export function NodeBody({ id, handle, outputHandle }: Props) {
  const { spec, shapes, problems } = useNodeEditing()
  const node = findNode(spec, id)
  if (!node) return null
  const own = problems.get(id) ?? []
  const input = inputShape(node, shapes)
  const { required, sections } = nodeLayout(node.type)
  return (
    <div className="tr-node-body">
      <InputRows node={node} handle={handle} problems={own} />
      {required.map((field) => (
        <NodeSetting key={field.name} node={node} field={field} problems={own} input={input} />
      ))}
      {sections.map((section) => (
        <NodeSection
          key={section.name}
          node={node}
          section={section}
          problems={own}
          input={input}
        />
      ))}
      {node.type === 'source' && <SourceOutput node={node} problems={own} handle={outputHandle} />}
    </div>
  )
}

/**
 * The output row of a source: how many frames it provides, at its
 * connection point. The count is the samples the run filter selects; a
 * sample the metric does not apply to gets no frame, so it is the most.
 */
function SourceOutput({
  node,
  problems,
  handle,
}: {
  node: SpecNode
  problems: readonly ChartProblem[]
  handle: ReactNode
}) {
  const { t } = useTranslation()
  const { spec } = useNodeEditing()
  const ready = problems.length === 0 && typeof node.metric === 'string' && node.metric !== ''
  const frames = useSourceFrames({ spec, node, enabled: ready })
  let label: string
  let state: 'ready' | 'loading' | 'none' | 'empty' | 'failed'
  if (!ready) {
    label = t('chartEditor.node.frames.noMetric')
    state = 'none'
  } else if (frames.isError) {
    label = t('chartEditor.node.frames.failed')
    state = 'failed'
  } else if (frames.data === undefined) {
    label = t('chartEditor.node.frames.counting')
    state = 'loading'
  } else {
    label = t('chartEditor.node.frames.count', { count: frames.data })
    state = frames.data === 0 ? 'empty' : 'ready'
  }
  return (
    <div className="tr-node-row tr-node-output">
      <span className="tr-node-label">{t('chartEditor.node.output')}</span>
      <span
        className="tr-node-frames"
        data-state={state}
        title={
          frames.isError && ready
            ? `${t('chartEditor.node.frames.hint')}\n\n${frames.error.message}`
            : t('chartEditor.node.frames.hint')
        }
        aria-live="polite"
      >
        {state === 'loading' ? <LoaderCircle size={12} aria-hidden /> : <Layers size={12} aria-hidden />}
        {label}
      </span>
      {handle}
    </div>
  )
}

function InputRows({
  node,
  handle,
  problems,
}: {
  node: SpecNode
  handle: Props['handle']
  problems: readonly ChartProblem[]
}) {
  const { t } = useTranslation()
  const { spec, onChange } = useNodeEditing()
  const info = nodeTypeInfo(node.type)
  if (info.inputs === 'one') {
    const error = problemText(problemsAt(problems, 'input'))
    return (
      <div className="tr-node-row tr-node-input" data-invalid={error ? '' : undefined} title={error}>
        {handle?.()}
        <span className="tr-node-label">{t('chartEditor.input')}</span>
        <span className="tr-node-muted">
          {typeof node.input === 'string' ? node.input : t('chartEditor.noInput')}
        </span>
        {typeof node.input === 'string' && (
          <Disconnect
            label={t('chartEditor.node.disconnect', { id: node.id })}
            onClick={() => onChange(setInput(spec, node.id, undefined))}
          />
        )}
      </div>
    )
  }
  if (info.inputs !== 'named') return null
  const inputs = node.inputs ?? {}
  const names = Object.keys(inputs).sort((a, b) =>
    a === 'a' ? -1 : b === 'a' ? 1 : a.localeCompare(b),
  )
  if (!names.includes('a')) names.unshift('a')
  return (
    <>
      {names.map((name) => {
        const error = problemText(problemsAt(problems, `inputs.${name}`))
        return (
          <div
            key={name}
            className="tr-node-row tr-node-input"
            data-invalid={error ? '' : undefined}
            title={error}
          >
            {handle?.(name)}
            <span className="tr-node-label tr-node-mono">{name}</span>
            <span className="tr-node-muted">{inputs[name] ?? t('chartEditor.noInput')}</span>
            {inputs[name] !== undefined && (
              <Disconnect
                label={t('chartEditor.node.disconnectNamed', { id: node.id, name })}
                onClick={() => onChange(setMatchInput(spec, node.id, name, undefined))}
              />
            )}
          </div>
        )
      })}
      <div className="tr-node-row tr-node-input">
        {handle?.(newInput)}
        <span className="tr-node-muted tr-node-span">{t('chartEditor.node.newInput')}</span>
      </div>
    </>
  )
}

/** Disconnects an input; the edge on the canvas goes with it. */
function Disconnect({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="tr-node-icon nodrag nokey"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Unplug size={14} aria-hidden />
    </button>
  )
}

/** A section of optional settings, closed until it has a value or a problem. */
function NodeSection({
  node,
  section,
  problems,
  input,
}: {
  node: SpecNode
  section: Section
  problems: readonly ChartProblem[]
  input: NodeShape | undefined
}) {
  const { t } = useTranslation()
  const { isOpen, setOpen } = useNodeEditing()
  const panelId = useId()
  const settings = settingsOf(node)
  const set = section.fields.filter((f) => isSet(f, settings)).length
  const invalid = section.fields.some((f) => fieldProblems(problems, f).length > 0)
  const open = isOpen(node.id, section.name) ?? (set > 0 || invalid)
  const name = t(`chartEditor.sections.${section.name}`)
  return (
    <div className="tr-node-section" data-open={open || undefined}>
      <button
        type="button"
        className="tr-node-section-head nodrag nokey"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(node.id, section.name, !open)}
      >
        <ChevronRight size={14} aria-hidden className="tr-node-chevron" />
        <span className="ui-grow">{name}</span>
        {set > 0 && (
          <span className="tr-node-count" title={t('chartEditor.node.setCount', { count: set })}>
            {set}
          </span>
        )}
        {invalid && (
          <>
            <span className="tr-node-dot" aria-hidden />
            <span className="ui-sr-only">{t('chartEditor.node.sectionProblems')}</span>
          </>
        )}
      </button>
      <div id={panelId} className="tr-node-section-panel" hidden={!open}>
        {open &&
          section.fields.map((field) => (
            <NodeSetting key={field.name} node={node} field={field} problems={problems} input={input} />
          ))}
      </div>
    </div>
  )
}

/**
 * One setting in a node: a field for a simple one, else a summary that
 * opens the setting in a dialog. A setting bound to a variable is shown as
 * the variable and changed in the dialog, where its switch is.
 */
function NodeSetting({
  node,
  field,
  problems,
  input,
}: {
  node: SpecNode
  field: FieldSpec
  problems: readonly ChartProblem[]
  input: NodeShape | undefined
}) {
  const { t } = useTranslation()
  const { spec, onChange, edit } = useNodeEditing()
  const errorId = useId()
  const settings = settingsOf(node)
  const value = settings[field.name]
  const label = t(`chartEditor.settings.${field.name}`)
  const error = problemText(fieldProblems(problems, field))
  const set = (next: unknown) => onChange(setSetting(spec, node.id, field.name, next))
  const open = () => edit(node.id, field.name)
  const errorLine = error && (
    <span id={errorId} className="tr-node-error">
      {error}
    </span>
  )

  if (isVar(value) || !editedInNode(field.field.kind)) {
    const summary = summarize(t, field, settings)
    return (
      <div className="tr-node-setting">
        <button
          type="button"
          className="tr-node-summary nodrag nokey"
          data-invalid={error ? '' : undefined}
          aria-haspopup="dialog"
          aria-describedby={error ? errorId : undefined}
          title={t('chartEditor.node.edit', { setting: label })}
          onClick={open}
        >
          <span className="tr-node-label" title={label}>
            {label}
          </span>
          <span
            className={summary === undefined ? 'tr-node-value tr-node-muted' : 'tr-node-value'}
            data-variable={isVar(value) || undefined}
          >
            {summary ??
              (field.required ? t('chartEditor.node.notSet') : t('chartEditor.node.default'))}
          </span>
          <SquarePen size={12} aria-hidden className="tr-node-edit" />
        </button>
        {errorLine}
      </div>
    )
  }

  const variables = field.variable ? variablesFor(spec.variables ?? [], field.variable) : []
  const control = (
    <InlineControl
      field={field}
      value={value}
      onChange={set}
      label={label}
      invalid={error !== undefined}
      describedBy={error ? errorId : undefined}
      input={input}
    />
  )
  return (
    <div className="tr-node-setting">
      <div className="tr-node-row">
        {control}
        {variables.length > 0 && (
          <button
            type="button"
            className="tr-node-icon nodrag nokey"
            aria-label={t('chartEditor.useVariable', { setting: label })}
            title={t('chartEditor.useVariable', { setting: label })}
            aria-haspopup="dialog"
            onClick={open}
          >
            <Variable size={14} aria-hidden />
          </button>
        )}
      </div>
      {errorLine}
    </div>
  )
}

type ControlProps = {
  field: FieldSpec
  value: unknown
  onChange: (value: unknown) => void
  label: string
  invalid: boolean
  describedBy: string | undefined
  input: NodeShape | undefined
}

/** The field of a simple setting, one row high: its label and its control. */
function InlineControl({ field, value, onChange, label, invalid, describedBy, input }: ControlProps) {
  const { t } = useTranslation()
  const id = useId()
  const kind = field.field
  const common = {
    id,
    className: 'tr-node-control nodrag nokey',
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
  }
  const labelled = (control: ReactNode) => (
    <>
      <label htmlFor={id} className="tr-node-label" title={label}>
        {label}
      </label>
      {control}
    </>
  )
  switch (kind.kind) {
    case 'boolean':
      return (
        <label className="tr-node-check nodrag nokey">
          <input
            type="checkbox"
            checked={value === true}
            onChange={(event) => onChange(event.target.checked ? true : undefined)}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
          />
          <span>{label}</span>
        </label>
      )
    case 'text':
    case 'identifier': {
      const required = field.required
      return labelled(
        <input
          {...common}
          className={`${common.className}${kind.kind === 'identifier' ? ' tr-node-mono' : ''}`}
          type="text"
          value={typeof value === 'string' ? value : ''}
          onChange={(event) =>
            onChange(event.target.value === '' && !required ? undefined : event.target.value)
          }
          required={required}
          spellCheck={false}
          autoComplete="off"
        />,
      )
    }
    case 'number':
      return labelled(
        <InlineNumber
          {...common}
          value={value}
          onChange={onChange}
          integer={kind.integer}
          min={kind.min}
          max={kind.max}
          fallback={kind.default}
        />,
      )
    case 'choice': {
      const current = typeof value === 'string' ? value : ''
      const options = kind.options as readonly string[]
      return labelled(
        <select
          {...common}
          value={current}
          onChange={(event) => onChange(event.target.value === '' ? undefined : event.target.value)}
        >
          <option value="">
            {t('chartEditor.defaultChoice', {
              value: t(`chartEditor.options.${kind.options[0] as ChoiceOption}`),
            })}
          </option>
          {kind.options.map((o) => (
            <option key={o} value={o}>
              {t(`chartEditor.options.${o}`)}
            </option>
          ))}
          {current !== '' && !options.includes(current) && <option value={current}>{current}</option>}
        </select>,
      )
    }
    case 'role':
      return labelled(
        <InlineName
          {...common}
          value={value}
          onChange={onChange}
          required={field.required}
          options={roleOptions(input, kind.accepts)}
        />,
      )
    case 'levels': {
      const { current, choices } = levelOptions(value, kind.panelsOnly)
      return labelled(
        <select
          {...common}
          value={current}
          onChange={(event) => {
            const next = event.target.value
            onChange(next === '' ? undefined : next === 'none' ? [] : next.split(','))
          }}
        >
          <option value="">
            {t(kind.panelsOnly ? 'chartEditor.levels.defaultPanel' : 'chartEditor.levels.default')}
          </option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {t(`chartEditor.levels.${c}`)}
            </option>
          ))}
        </select>,
      )
    }
    case 'flattenLevels': {
      const current = value === 'all' ? 'all' : typeof value === 'number' ? String(value) : ''
      const counts = ['2', '3', '4']
      return labelled(
        <select
          {...common}
          value={current}
          onChange={(event) => {
            const next = event.target.value
            onChange(next === '' ? undefined : next === 'all' ? 'all' : Number(next))
          }}
        >
          <option value="">{t('chartEditor.node.oneLevel')}</option>
          {counts.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          {current !== '' && current !== 'all' && !counts.includes(current) && (
            <option value={current}>{current}</option>
          )}
          <option value="all">{t('chartEditor.allLevels')}</option>
        </select>,
      )
    }
    default:
      return null
  }
}

type InputProps = {
  id: string
  className: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
  value: unknown
  onChange: (value: unknown) => void
}

/**
 * A number: the text is kept while it is typed; the setting gets a number
 * once the text is one, and is left out when it is empty.
 */
function InlineNumber({
  value,
  onChange,
  integer,
  min,
  max,
  fallback,
  ...rest
}: InputProps & { integer?: boolean; min?: number; max?: number; fallback?: number }) {
  const { t } = useTranslation()
  const shown = typeof value === 'number' ? String(value) : ''
  const [text, setText] = useState(shown)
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
    <input
      {...rest}
      aria-invalid={rest['aria-invalid'] ?? (bad || undefined)}
      {...(bad ? { title: numberProblem(t, { integer, min, max }) } : {})}
      {...(fallback !== undefined
        ? { placeholder: t('chartEditor.defaultChoice', { value: formatNumber(fallback) }) }
        : {})}
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(event) => {
        const next = event.target.value
        setText(next)
        const n = next.trim() === '' ? undefined : Number(next)
        if (n === undefined) onChange(undefined)
        else if (Number.isFinite(n)) onChange(n)
      }}
      autoComplete="off"
    />
  )
}

/** A column or attribute, typed or picked from what the input has. */
function InlineName({
  value,
  onChange,
  required,
  options,
  ...rest
}: InputProps & { required: boolean; options: readonly string[] }) {
  const listId = useId()
  return (
    <>
      <input
        {...rest}
        className={`${rest.className} tr-node-mono`}
        type="text"
        list={options.length ? listId : undefined}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) =>
          onChange(event.target.value === '' && !required ? undefined : event.target.value)
        }
        required={required}
        spellCheck={false}
        autoComplete="off"
      />
      {options.length > 0 && (
        <datalist id={listId}>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </datalist>
      )}
    </>
  )
}
