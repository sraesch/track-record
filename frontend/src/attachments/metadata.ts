import type { TFunction } from 'i18next'
import { formatNumber } from '../format'

// The metadata an uploader stores with an attachment (FR-5, ADR 0030): a
// JSON object. A number, or `{"value": n, "unit": "u"}`, is a quantity;
// one under the name of a series' x-dimension places a sample's file on
// that series (the server works that out).

/** One entry of the metadata, as text. */
export type MetadataEntry = { key: string; value: string }

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** A quantity: `{"value": <number>, "unit": "<unit>"}` and nothing else. */
function quantity(v: unknown): { value: number; unit: string } | undefined {
  if (!isObject(v) || Object.keys(v).length !== 2) return undefined
  const { value, unit } = v
  return typeof value === 'number' && typeof unit === 'string'
    ? { value, unit }
    : undefined
}

/** A value of the metadata as text: quantities with their unit. */
export function metadataValue(v: unknown, t: TFunction): string {
  const q = quantity(v)
  if (q) {
    return q.unit
      ? t('common.valueWithUnit', { value: formatNumber(q.value), unit: q.unit })
      : formatNumber(q.value)
  }
  if (typeof v === 'number') return formatNumber(v)
  if (typeof v === 'string') return v
  return JSON.stringify(v)
}

/** The entries of the metadata by key; none for anything but an object. */
export function metadataEntries(metadata: unknown, t: TFunction): MetadataEntry[] {
  if (!isObject(metadata)) return []
  return Object.keys(metadata)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => ({ key, value: metadataValue(metadata[key], t) }))
}
