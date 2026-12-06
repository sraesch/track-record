import type { DerivedMetric, Metric } from '../api/client'
import type { DslDerivedInfo, DslMetricInfo, DslNames } from './syntax'

/**
 * The names an expression editor offers, with units, descriptions and how
 * each metric is stored, from the metric lists of the API. `except` leaves
 * out a derived metric (the one being edited).
 */
export function dslNames(
  metrics: readonly Metric[] | undefined,
  derived: readonly Pick<DerivedMetric, 'name' | 'unit' | 'description'>[] | undefined,
  except?: string,
): Pick<DslNames, 'metrics' | 'derived' | 'metricInfo' | 'derivedInfo'> {
  const metricInfo: Record<string, DslMetricInfo> = {}
  for (const m of metrics ?? []) {
    metricInfo[m.name] = {
      unit: m.unit,
      description: m.description,
      measurements: m.has_measurements,
      seriesX: m.series_x_units,
    }
  }
  const others = (derived ?? []).filter((m) => m.name !== except)
  const derivedInfo: Record<string, DslDerivedInfo> = {}
  for (const m of others) {
    derivedInfo[m.name] = { unit: m.unit, description: m.description }
  }
  return {
    metrics: (metrics ?? []).map((m) => m.name),
    derived: others.map((m) => m.name),
    metricInfo,
    derivedInfo,
  }
}
