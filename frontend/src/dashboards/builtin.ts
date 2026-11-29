import type { TFunction } from 'i18next'

const named = ['compare', 'trends', 'series'] as const

/** The name of a built-in chart (ADR 0022) as the side menu calls it. */
export function builtinTitle(t: TFunction, name: string): string {
  return (named as readonly string[]).includes(name)
    ? t(`nav.items.${name as (typeof named)[number]}`)
    : name
}
