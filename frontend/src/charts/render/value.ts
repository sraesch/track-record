// The single value (docs/rest/chart-spec.md, "Visualizations"; FR-24): one
// number per point, optionally compared with `compare` as an absolute and a
// relative difference. A difference against no value is not computable
// (FR-12a). It is text, not a canvas: readable by screen readers and themed by
// the design system.
import type { TFunction } from 'i18next'
import { formatNumber } from '../../format'
import { type ChartTree, columnValue } from './data'
import { formatValue } from './labels'
import { layoutPanels } from './layout'
import { columnUnit } from './line'
import type { Value } from './spec'

export type ValueTile = {
  key: string
  /** The name of the frame (its color group or what sets it apart). */
  name: string
  value: string
  exact?: string
  noValue: boolean
  compare?: {
    value: string
    noValue: boolean
    /** `+0.25 s`; null when not computable. */
    absolute: string | null
    /** `+20 %`; null when not computable (also against zero). */
    relative: string | null
  }
}

export type ValuePanel = { id: string; title: string; tiles: ValueTile[] }

function signed(text: string, d: number): string {
  return d > 0 ? `+${text}` : text
}

export function valuePanels(
  viz: Value,
  tree: ChartTree,
  t: TFunction,
): ValuePanel[] {
  return layoutPanels(tree, viz.levels, { t }).map((panel) => ({
    id: panel.id,
    title: panel.title,
    tiles: panel.series.flatMap((s, f) =>
      s.frame.points.map((_, i): ValueTile => {
        // The server puts compare into the unit of value where it converts.
        const unit = columnUnit(s.frame, viz.value)
        const v = columnValue(s.frame, i, viz.value)
        const tile: ValueTile = {
          key: `${f}:${i}`,
          name: s.name,
          value: v === null ? t('charts.noValue') : formatValue(v, unit, t),
          exact: v === null ? undefined : formatNumber(v),
          noValue: v === null,
        }
        if (viz.compare) {
          const c = columnValue(s.frame, i, viz.compare)
          const compareUnit = columnUnit(s.frame, viz.compare)
          // Values in units that do not convert have no difference.
          const d =
            v !== null && c !== null && compareUnit === unit ? v - c : null
          tile.compare = {
            value:
              c === null
                ? t('charts.noValue')
                : formatValue(c, compareUnit, t),
            noValue: c === null,
            absolute:
              d === null ? null : signed(formatValue(d, unit, t), d),
            relative:
              d === null || c === 0 || c === null
                ? null
                : signed(
                    t('charts.value.percent', {
                      value: formatValue((d / Math.abs(c)) * 100, '', t),
                    }),
                    d,
                  ),
          }
        }
        return tile
      }),
    ),
  }))
}
