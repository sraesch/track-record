// One line of text for a setting that a node on the canvas does not edit
// itself (lists, expressions, the run filter, axes): what the node shows,
// and a click on it opens the setting in a dialog. Pure, so it is
// unit-tested.
import type { TFunction } from 'i18next'
import { fieldLabel } from '../../variables/errors'
import type { FieldSpec } from '../model/catalogue'
import { isVar } from '../model/types'
import { type FunctionSetting, formatLiteral, functionColumn } from '../forms/options'

/** A value as the node shows it: a variable as `$name`, a list joined. */
export function valueText(t: TFunction, value: unknown): string {
  if (isVar(value)) return t('chartEditor.node.variable', { name: value.var })
  if (Array.isArray(value)) return value.map((v) => valueText(t, v)).join(', ')
  return formatLiteral(value)
}

const opSymbols: Record<string, string> = { '!=': '≠', '<=': '≤', '>=': '≥' }

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && !isVar(value)
    ? (value as Record<string, unknown>)
    : undefined

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/**
 * The summary of a setting, from the settings of its node (`combine` and
 * `key` read several); undefined when it is not set.
 */
export function summarize(
  t: TFunction,
  field: FieldSpec,
  settings: Record<string, unknown>,
): string | undefined {
  const value = settings[field.name]
  if (isVar(value)) return valueText(t, value)
  const joined = (parts: string[]) => (parts.length ? parts.join(' · ') : undefined)
  switch (field.field.kind) {
    case 'metric':
    case 'expression':
      return typeof value === 'string' && value.trim() !== '' ? value : undefined
    case 'runFilter':
      return joined(
        Object.entries(record(value) ?? {}).map(
          ([name, v]) => `${fieldLabel(t, name)}: ${valueText(t, v)}`,
        ),
      )
    case 'attrList': {
      const text = valueText(t, list(value))
      return text === '' ? undefined : text
    }
    case 'conditions':
      return joined(
        list(value).map((c) => {
          const { attribute = '', op = '=', value: v } = (record(c) ?? {}) as {
            attribute?: string
            op?: string
            value?: unknown
          }
          const symbol = opSymbols[op] ?? op
          return op === 'exists' ? `${attribute} ${symbol}` : `${attribute} ${symbol} ${valueText(t, v)}`
        }),
      )
    case 'sortKeys':
      return joined(
        list(value).map((k) => {
          const { key = '', desc } = (record(k) ?? {}) as { key?: string; desc?: boolean }
          return `${valueText(t, key)} ${desc ? '↓' : '↑'}`
        }),
      )
    case 'functions': {
      const names = list(value).map((f) => functionColumn(f as FunctionSetting))
      return names.length ? names.join(', ') : undefined
    }
    case 'combine': {
      if ('expressions' in settings) {
        return joined(
          list(settings.expressions).map((e) => {
            const { name = '', expression = '' } = (record(e) ?? {}) as {
              name?: string
              expression?: string
            }
            return `${name} = ${expression}`
          }),
        )
      }
      const names = list(settings.functions).map((f) => functionColumn(f as FunctionSetting))
      if (!names.length) return undefined
      return settings.column === undefined
        ? names.join(', ')
        : t('chartEditor.node.functionsOf', {
            functions: names.join(', '),
            column: valueText(t, settings.column),
          })
    }
    case 'matchKey': {
      const mode = 'only' in settings ? 'only' : 'except' in settings ? 'except' : undefined
      if (!mode) return undefined
      return t(`chartEditor.node.${mode}`, { list: valueText(t, settings[mode]) })
    }
    case 'axes':
      return joined(
        Object.entries(record(value) ?? {}).map(([role, axis]) => {
          const { unit, log } = (record(axis) ?? {}) as { unit?: unknown; log?: boolean }
          const parts = [
            ...(unit !== undefined ? [valueText(t, unit)] : []),
            ...(log ? [t('chartEditor.node.log')] : []),
          ]
          return `${t(`chartEditor.settings.${role as 'x'}`)}: ${parts.join(', ')}`
        }),
      )
    default:
      return value === undefined ? undefined : valueText(t, value)
  }
}

/** Whether a setting is set in the node (`combine` and `key` read several). */
export function isSet(field: FieldSpec, settings: Record<string, unknown>): boolean {
  if (field.field.kind === 'matchKey') return 'only' in settings || 'except' in settings
  if (field.field.kind === 'combine') {
    return ['column', 'functions', 'expressions'].some((k) => k in settings)
  }
  return settings[field.name] !== undefined
}

/** The paths of a node's problems that a setting shows. */
export function settingPaths(field: FieldSpec): string[] {
  return field.name === 'combine'
    ? ['column', 'functions', 'expressions']
    : field.name === 'key'
      ? ['except', 'only']
      : [field.name]
}
