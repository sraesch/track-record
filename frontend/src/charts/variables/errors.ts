import type { TFunction } from 'i18next'
import type { VarError } from './variables'

/** Why a value does not fit its variable, in words. */
export function varErrorText(t: TFunction, error: VarError): string {
  return t(`variables.errors.${error.kind}`, {
    value: error.value ?? '',
    field: 'field' in error ? error.field : '',
  })
}
