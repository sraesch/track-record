// Fields that edit lists of rows: conditions, sort keys, functions, the
// expressions of a combine, and the axes of a visualization.
import { Checkbox, SegmentedControl, TextField } from '@graphite/react'
import { Plus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ExpressionField } from '../../../dsl/ExpressionField'
import { Button, IconButton, Select } from '../../../ui'
import { problemsAt } from '../model/problems'
import { conditionOps, type SettingName } from '../model/catalogue'
import type { ChartProblem } from '../model/types'
import { NameSetting, NumberSetting, TextSetting } from './fields'
import { problemText, spanProblems, useFormContext } from './FormContext'
import {
  columnOptions,
  formatLiteral,
  type FunctionSetting,
  functionColumn,
  matchInputs,
  parseLiteral,
} from './options'
import { WithHelp } from './SettingHelp'
import { useSettingHelp } from './useSettingHelp'
import { VarOr } from './VarOr'
import { AttrListSetting } from './fields'
import { keyOptions, numericAttributes, roleOptions } from './options'

type ListProps = {
  label: string
  value: unknown
  onChange: (value: unknown) => void
  /** Path of the setting, for its problems (`conditions`). */
  path: string
  /** A link to the help next to the label (`useSettingHelp`). */
  helpLink?: ReactNode
}

const rowsOf = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

const setRow = <T,>(rows: T[], index: number, row: T) =>
  rows.map((r, i) => (i === index ? row : r))

/** Problems of one row and its fields as one text. */
function rowError(problems: readonly ChartProblem[], path: string) {
  return problemText(problemsAt(problems, path))
}

type Condition = { attribute?: string; op?: string; value?: unknown }

/** The conditions of a filter: attribute, operator and value each. */
export function ConditionsSetting({ label, value, onChange, path, helpLink }: ListProps) {
  const { t } = useTranslation()
  const { problems, input } = useFormContext()
  const rows = rowsOf<Condition>(value)
  const attributes = roleOptions(input, 'any')
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label tr-editor-legend">
        {label}
        {helpLink}
      </legend>
      <ListProblems problems={problems} path={path} />
      {rows.length === 0 && <p className="ui-text ui-secondary">{t('chartEditor.noConditions')}</p>}
      {rows.map((row, index) => {
        const at = `${path}[${index}]`
        const n = index + 1
        const change = (next: Condition) => onChange(setRow(rows, index, next))
        return (
          <div key={index} className="tr-editor-rowcard">
            <NameSetting
              label={t('chartEditor.condition.attribute', { n })}
              value={row.attribute ?? ''}
              onChange={(attribute) => change({ ...row, attribute: (attribute as string) ?? '' })}
              options={attributes}
              required
              error={rowError(problems, `${at}.attribute`)}
            />
            <Select<string>
              label={t('chartEditor.condition.op', { n })}
              value={row.op ?? '='}
              onChange={(op) => {
                if (op === 'exists') {
                  const { value: _, ...rest } = row
                  change({ ...rest, op })
                } else change({ ...row, op, value: row.value ?? '' })
              }}
              options={conditionOps.map((op) => ({
                value: op,
                label: t(`chartEditor.ops.${op}`),
              }))}
            />
            {row.op !== 'exists' && (
              <VarOr
                label={t('chartEditor.condition.value', { n })}
                expect="value"
                value={row.value}
                onChange={(next) => change({ ...row, value: next })}
                empty=""
                error={rowError(problems, `${at}.value`)}
              >
                <TextField
                  label={t('chartEditor.condition.value', { n })}
                  value={formatLiteral(row.value)}
                  onChange={(event) => change({ ...row, value: parseLiteral(event.target.value) })}
                  help={t('chartEditor.condition.valueHelp')}
                  error={rowError(problems, `${at}.value`)}
                  className="ui-mono-input"
                  spellCheck={false}
                  autoComplete="off"
                />
              </VarOr>
            )}
            <RemoveRow
              label={t('chartEditor.condition.remove', { n })}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            />
            {rowError(problems, at) && !rowError(problems, `${at}.value`) && !rowError(problems, `${at}.attribute`) && (
              <p className="ui-text tr-editor-error">{rowError(problems, at)}</p>
            )}
          </div>
        )
      })}
      <AddRow
        label={t('chartEditor.condition.add')}
        onClick={() => onChange([...rows, { attribute: '', op: '=', value: '' }])}
      />
    </fieldset>
  )
}

type SortKey = { key?: string; desc?: boolean }

/** The keys of a sort, each ascending or descending. */
export function SortKeysSetting({ label, value, onChange, path, helpLink }: ListProps) {
  const { t } = useTranslation()
  const { problems, input } = useFormContext()
  const rows = rowsOf<SortKey>(value)
  const options = roleOptions(input, 'any')
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label tr-editor-legend">
        {label}
        {helpLink}
      </legend>
      <ListProblems problems={problems} path={path} />
      {rows.length === 0 && <p className="ui-text ui-secondary">{t('chartEditor.noSortKeys')}</p>}
      {rows.map((row, index) => {
        const n = index + 1
        const change = (next: SortKey) => onChange(setRow(rows, index, next))
        return (
          <div key={index} className="tr-editor-rowcard">
            <NameSetting
              label={t('chartEditor.sortKey.key', { n })}
              value={row.key ?? ''}
              onChange={(key) => change({ ...row, key: (key as string) ?? '' })}
              options={options}
              required
              error={rowError(problems, `${path}[${index}]`)}
            />
            <Checkbox
              label={t('chartEditor.sortKey.desc', { n })}
              checked={row.desc === true}
              onCheckedChange={(desc) => {
                const { desc: _, ...rest } = row
                change(desc ? { ...rest, desc } : rest)
              }}
            />
            <RemoveRow
              label={t('chartEditor.sortKey.remove', { n })}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            />
          </div>
        )
      })}
      <AddRow
        label={t('chartEditor.sortKey.add')}
        onClick={() => onChange([...rows, { key: '' }])}
      />
    </fieldset>
  )
}

/** The functions of a reduce or combine, a percentile with its `p`. */
export function FunctionsSetting({
  label,
  value,
  onChange,
  path,
  allowed,
  helpLink,
}: ListProps & { allowed: readonly string[] }) {
  const { t } = useTranslation()
  const { problems } = useFormContext()
  const rows = rowsOf<FunctionSetting>(value)
  const nameOf = (f: FunctionSetting) => (typeof f === 'string' ? f : f.function)
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label tr-editor-legend">
        {label}
        {helpLink}
      </legend>
      <ListProblems problems={problems} path={path} />
      <p className="ui-text ui-secondary">{t('chartEditor.functionsHelp')}</p>
      {rows.map((row, index) => {
        const n = index + 1
        const name = nameOf(row)
        const change = (next: FunctionSetting) => onChange(setRow(rows, index, next))
        return (
          <div key={index} className="tr-editor-rowcard">
            <Select<string>
              label={t('chartEditor.function.name', { n })}
              value={name}
              onChange={(next) =>
                change(next === 'percentile' ? { function: next, p: 95 } : next)
              }
              options={[
                ...allowed.map((f) => ({ value: f, label: f })),
                ...(allowed.includes(name) ? [] : [{ value: name, label: name }]),
              ]}
              help={t('chartEditor.function.column', { column: functionColumn(row) })}
              error={rowError(problems, `${path}[${index}]`)}
            />
            {name === 'percentile' && (
              <NumberSetting
                label={t('chartEditor.function.p', { n })}
                value={typeof row === 'object' ? row.p : undefined}
                onChange={(p) =>
                  change({ function: 'percentile', ...(typeof p === 'number' ? { p } : {}) })
                }
                min={0}
                max={100}
              />
            )}
            <RemoveRow
              label={t('chartEditor.function.remove', { n })}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            />
          </div>
        )
      })}
      <AddRow
        label={t('chartEditor.function.add')}
        onClick={() => onChange([...rows, allowed.find((f) => !rows.includes(f)) ?? 'mean'])}
      />
    </fieldset>
  )
}

type Expression = { name?: string; expression?: string; unit?: string }

/**
 * A combine: functions across the frames of a group, or expressions over
 * the frames of a match (docs/rest/chart-spec.md, "combine"); one or the other.
 */
export function CombineSetting({
  settings,
  onChange,
  allowed,
}: {
  settings: Record<string, unknown>
  onChange: (settings: Record<string, unknown>) => void
  allowed: readonly string[]
}) {
  const { t } = useTranslation()
  const { problems, input, names } = useFormContext()
  const mode = 'expressions' in settings ? 'expressions' : 'functions'
  const rows = rowsOf<Expression>(settings.expressions)
  const inputs = matchInputs(input)
  const exprNames = {
    ...names,
    inputs: inputs.map((i) => ({ name: i.name, columns: i.columns })),
    attributes: numericAttributes(input?.attributes ?? [], names.parameters),
  }
  const columnHelp = useSettingHelp('column', t('chartEditor.settings.column'))
  const functionsHelp = useSettingHelp('functions', t('chartEditor.settings.functions'))
  const expressionsHelp = useSettingHelp('expressions', t('chartEditor.combine.expressions'))
  return (
    <>
      <div className="g-field">
        <span className="g-label" id="tr-editor-combine-mode">
          {t('chartEditor.combine.mode')}
        </span>
        <SegmentedControl<'functions' | 'expressions'>
          aria-label={t('chartEditor.combine.mode')}
          value={mode}
          onChange={(next) =>
            onChange(
              next === 'functions'
                ? { functions: ['mean'] }
                : { expressions: [{ name: 'difference', expression: 'a - b' }] },
            )
          }
          items={[
            { value: 'functions', label: t('chartEditor.combine.functions') },
            { value: 'expressions', label: t('chartEditor.combine.expressions') },
          ]}
        />
        <span className="g-help">
          {mode === 'functions'
            ? t('chartEditor.combine.functionsHelp')
            : t('chartEditor.combine.expressionsHelp')}
        </span>
      </div>
      {mode === 'functions' ? (
        <>
          <VarOr
            label={t('chartEditor.settings.column')}
            expect={{ type: 'attribute', list: false }}
            value={settings.column}
            onChange={(column) => onChange({ ...settings, column })}
            empty={undefined}
            error={problemText(problemsAt(problems, 'column'))}
            helpLink={columnHelp}
          >
            <NameSetting
              label={t('chartEditor.settings.column')}
              value={settings.column}
              onChange={(column) => onChange({ ...settings, column })}
              options={columnOptions(input)}
              help={t('chartEditor.columnHelp')}
              error={problemText(problemsAt(problems, 'column'))}
              helpLink={columnHelp}
            />
          </VarOr>
          <FunctionsSetting
            label={t('chartEditor.settings.functions')}
            value={settings.functions}
            onChange={(functions) => onChange({ ...settings, functions })}
            path="functions"
            allowed={allowed}
            helpLink={functionsHelp}
          />
        </>
      ) : (
        <fieldset className="tr-editor-list">
          <legend className="g-label tr-editor-legend">
            {t('chartEditor.combine.expressions')}
            {expressionsHelp}
          </legend>
          <ListProblems problems={problems} path="expressions" />
          {inputs.length === 0 && (
            <p className="ui-text ui-secondary">{t('chartEditor.combine.noMatch')}</p>
          )}
          {rows.map((row, index) => {
            const n = index + 1
            const at = `expressions[${index}]`
            const change = (next: Expression) =>
              onChange({ ...settings, expressions: setRow(rows, index, next) })
            const exprProblems = problemsAt(problems, `${at}.expression`)
            return (
              <div key={index} className="tr-editor-rowcard">
                <TextSetting
                  label={t('chartEditor.expression.name', { n })}
                  value={row.name ?? ''}
                  onChange={(name) => change({ ...row, name: (name as string) ?? '' })}
                  required
                  mono
                  error={rowError(problems, `${at}.name`)}
                />
                <ExpressionField
                  label={t('chartEditor.expression.expression', { n })}
                  value={row.expression ?? ''}
                  onChange={(expression) => change({ ...row, expression })}
                  problems={spanProblems(row.expression ?? '', exprProblems)}
                  names={exprNames}
                  mode="columns"
                  helperText={problemText(exprProblems) ?? t('chartEditor.expression.help')}
                  invalid={exprProblems.length > 0}
                />
                <TextSetting
                  label={t('chartEditor.expression.unit', { n })}
                  value={row.unit}
                  onChange={(unit) => {
                    const { unit: _, ...rest } = row
                    change(unit === undefined ? rest : { ...rest, unit: unit as string })
                  }}
                  help={t('chartEditor.expression.unitHelp')}
                  error={rowError(problems, `${at}.unit`)}
                />
                <RemoveRow
                  label={t('chartEditor.expression.remove', { n })}
                  onClick={() =>
                    onChange({ ...settings, expressions: rows.filter((_, i) => i !== index) })
                  }
                />
              </div>
            )
          })}
          <AddRow
            label={t('chartEditor.expression.add')}
            onClick={() =>
              onChange({ ...settings, expressions: [...rows, { name: '', expression: '' }] })
            }
          />
        </fieldset>
      )}
    </>
  )
}

/**
 * The key of a match: all attributes except some, or only some
 * (docs/rest/chart-spec.md, "match"). The family `source` never counts.
 */
export function MatchKeySetting({
  settings,
  onChange,
  helpLink,
}: {
  settings: Record<string, unknown>
  onChange: (settings: Record<string, unknown>) => void
  /** A link to the help next to the label (`useSettingHelp`). */
  helpLink?: ReactNode
}) {
  const { t } = useTranslation()
  const { problems, input } = useFormContext()
  const mode = 'only' in settings ? 'only' : 'except'
  const { except, only, ...rest } = settings
  const key = mode === 'only' ? 'only' : 'except'
  return (
    <>
      <WithHelp link={helpLink}>
        <Select<'except' | 'only'>
          label={t('chartEditor.match.mode')}
          value={mode}
          onChange={(next) =>
            onChange(next === 'only' ? { ...rest, only: except ?? [] } : { ...rest, except: only ?? [] })
          }
          options={[
            { value: 'except', label: t('chartEditor.match.except') },
            { value: 'only', label: t('chartEditor.match.only') },
          ]}
          help={t('chartEditor.match.help')}
        />
      </WithHelp>
      <VarOr
        label={t(`chartEditor.settings.${key}`)}
        expect={{ type: 'attribute', list: true }}
        value={settings[key]}
        onChange={(next) => onChange({ ...rest, [key]: next })}
        empty={[]}
        error={problemText(problemsAt(problems, key))}
      >
        <AttrListSetting
          label={t(`chartEditor.settings.${key}`)}
          value={settings[key]}
          onChange={(next) => onChange({ ...rest, [key]: next })}
          options={keyOptions(input)}
          error={problemText(problemsAt(problems, key))}
        />
      </VarOr>
    </>
  )
}

type Axis = { unit?: unknown; log?: boolean }
type AxisRole = 'x' | 'y' | 'category' | 'value'

/** Per axis of a visualization: the unit to convert to and a log scale. */
export function AxesSetting({
  value,
  onChange,
  roles,
  categories,
  helpLink,
}: {
  value: unknown
  onChange: (value: unknown) => void
  roles: readonly SettingName[]
  /** Roles on a category axis: no log scale. */
  categories: readonly SettingName[]
  /** A link to the help next to the label (`useSettingHelp`). */
  helpLink?: ReactNode
}) {
  const { t } = useTranslation()
  const { problems } = useFormContext()
  const axes =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, Axis>)
      : {}
  const setAxis = (role: string, axis: Axis) => {
    const next = { ...axes }
    const clean: Axis = {
      ...(axis.unit !== undefined ? { unit: axis.unit } : {}),
      ...(axis.log ? { log: true } : {}),
    }
    if (Object.keys(clean).length) next[role] = clean
    else delete next[role]
    onChange(Object.keys(next).length ? next : undefined)
  }
  return (
    <fieldset className="tr-editor-list">
      <legend className="g-label tr-editor-legend">
        {t('chartEditor.settings.axes')}
        {helpLink}
      </legend>
      <ListProblems
        problems={problems}
        path="axes"
        // Axes of roles the form does not show (e.g. `axes.low` from JSON).
        also={problems.filter((p) => {
          const role = /^axes\.([^.]+)/.exec(p.setting ?? '')?.[1]
          return role !== undefined && !(roles as readonly string[]).includes(role)
        })}
      />
      {roles.map((role) => {
        const axis = axes[role] ?? {}
        const roleLabel = t(`chartEditor.axis.roles.${role as AxisRole}`)
        const unitLabel = t('chartEditor.axis.unit', { role: roleLabel })
        const error = problemText(problemsAt(problems, `axes.${role}`))
        return (
          <div key={role} className="tr-editor-rowcard">
            <VarOr
              label={unitLabel}
              expect={{ type: 'text', list: false }}
              value={axis.unit}
              onChange={(unit) => setAxis(role, { ...axis, unit })}
              empty={undefined}
              error={error}
            >
              <TextSetting
                label={unitLabel}
                value={axis.unit}
                onChange={(unit) => setAxis(role, { ...axis, unit })}
                help={t('chartEditor.axis.unitHelp')}
                error={error}
              />
            </VarOr>
            {/* A log scale set on a category axis (from JSON) stays visible, so it can be removed. */}
            {(!categories.includes(role) || axis.log === true) && (
              <Checkbox
                label={t('chartEditor.axis.log', { role: roleLabel })}
                checked={axis.log === true}
                onCheckedChange={(log) => setAxis(role, { ...axis, log })}
              />
            )}
          </div>
        )
      })}
    </fieldset>
  )
}

/**
 * Problems of a list itself (`by`: "sort needs at least one key"), which
 * no row shows; `also` adds others no field shows.
 */
export function ListProblems({
  problems,
  path,
  also = [],
}: {
  problems: readonly ChartProblem[]
  path: string
  also?: readonly ChartProblem[]
}) {
  const own = [...problems.filter((p) => p.setting === path), ...also]
  if (own.length === 0) return null
  return <p className="ui-text tr-editor-error">{problemText(own)}</p>
}

function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div>
      <Button size="sm" icon={Plus} onClick={onClick}>
        {label}
      </Button>
    </div>
  )
}

function RemoveRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconButton
      className="tr-editor-remove-row"
      size="sm"
      icon={X}
      label={label}
      onClick={onClick}
    />
  )
}
