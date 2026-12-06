import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { DslEditorTexts, DslInfo } from './DslEditor'
import {
  type DslCompletionOption,
  derivedReference,
  dslFunctions,
  quoteName,
} from './syntax'

/** How a name is written in an expression: `series.fps`, `derived.x`, `load_time`. */
export function reference(option: DslCompletionOption): string {
  if (option.kind === 'series') return `series.${quoteName(option.label)}`
  if (option.kind === 'derived') return derivedReference(option.label)
  if (option.kind === 'metric') return quoteName(option.label)
  return option.label
}

/** The texts of the expression editor and its reference, translated. */
export function useDslTexts(): DslEditorTexts & {
  /** The unit of a name, e.g. `fps over s`; undefined when unknown. */
  unit: (option: DslCompletionOption) => string | undefined
} {
  const { t } = useTranslation()
  return useMemo(() => {
    const unitOf = (unit: string) => unit || t('dsl.units.none')
    const unit = (option: DslCompletionOption) => {
      if (option.unit === undefined) return undefined
      const x = option.xUnits ?? []
      return option.kind === 'series' && x.length > 0
        ? t('dsl.units.series', {
            y: unitOf(option.unit),
            x: x.map(unitOf).join(', '),
          })
        : unitOf(option.unit)
    }
    const info = (option: DslCompletionOption): DslInfo | null => {
      const kindLabel = t(`dsl.kinds.${option.kind}`)
      if (option.kind === 'function') {
        const fn = dslFunctions.find((f) => f.name === option.label)
        if (!fn) return null
        return {
          title: fn.name,
          kind: 'function',
          kindLabel,
          signature: fn.signature,
          text: t(`dsl.functions.${fn.name}`),
          rows: [],
        }
      }
      if (
        option.kind !== 'metric' &&
        option.kind !== 'series' &&
        option.kind !== 'derived'
      ) {
        return null
      }
      const u = unit(option)
      return {
        title: reference(option),
        kind: option.kind,
        kindLabel,
        ...(option.description ? { text: option.description } : {}),
        rows: u === undefined ? [] : [[t('dsl.units.label'), u]],
      }
    }
    return {
      detail: (option) =>
        option.kind === 'function' || option.kind === 'value'
          ? ''
          : (unit(option) ??
            (option.kind === 'keyword' ? t('dsl.kinds.keyword') : '')),
      section: (kind) => t(`dsl.sections.${kind}`),
      info,
      placeholder: t('dsl.placeholder'),
      unit,
    }
  }, [t])
}
