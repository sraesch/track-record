import type { TFunction } from 'i18next'
import { type RunFilterFieldName, runFilterField } from './runFilterFields'
import type { VarError } from './variables'

/** The label of a run filter field; the field's name for an unknown one. */
export function fieldLabel(t: TFunction, name: string): string {
  return runFilterField(name)
    ? t(`variables.filterFields.${name as RunFilterFieldName}`)
    : name
}

/** Why a value does not fit its variable, in words. */
export function varErrorText(t: TFunction, error: VarError): string {
  const field = 'field' in error ? error.field : undefined
  if (error.kind === 'field') {
    return t('variables.errors.field', { field: field ?? '' })
  }
  const message = t(`variables.errors.${error.kind}`, {
    value: error.value ?? '',
  })
  return field
    ? t('variables.errors.inField', { field: fieldLabel(t, field), message })
    : message
}
