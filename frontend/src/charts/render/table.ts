// The table (docs/rest/chart-spec.md, "Visualizations"; FR-16, FR-24): one row
// per point with the listed columns and attributes. `across` pivots an
// attribute into columns; `differs` marks where an attribute differs from the
// same attribute of a matched partner (`sut.id` and `b.sut.id`). No value is
// shown as such (FR-12a).
import type { TFunction } from 'i18next'
import { formatNumber } from '../../format'
import {
  type ChartFrame,
  type ChartTree,
  categoryKey,
  depthOf,
  pointAttribute,
  roleSource,
  roleUnits,
  roleValue,
  framesOf,
} from './data'
import { formatValue } from './labels'
import { type Panel, layoutPanels } from './layout'
import type { Table } from './spec'

/** An attribute that differs from the same attribute of a partner. */
export type Difference = {
  name: string
  value: string
  partner: string
  partnerValue: string
}

export type TableCell = {
  text: string
  /** Every digit of a number, for its title. */
  exact?: string
  numeric: boolean
  noValue: boolean
  differences: Difference[]
}

export type TableHeader = { key: string; name: string; unit: string }

export type TableModel = {
  id: string
  /** The key of the panel's group; empty without panels. */
  title: string
  headers: TableHeader[]
  rows: { key: string; cells: TableCell[] }[]
}

const emptyCell = (t: TFunction): TableCell => ({
  text: t('common.none'),
  numeric: false,
  noValue: false,
  differences: [],
})

function isColumn(frames: readonly ChartFrame[], name: string) {
  return frames.some((f) => roleSource(f, name).kind === 'column')
}

/** A cell of role `name` at point `i`. */
function cell(
  frame: ChartFrame,
  i: number,
  name: string,
  t: TFunction,
  /** The column has several units: each cell shows its own. */
  ownUnit = false,
  /** Columns computed against a partner: no value is not computable. */
  computed: readonly string[] = [],
): TableCell {
  const { value, unit } = roleValue(frame, i, name)
  const column = roleSource(frame, name).kind === 'column'
  if (value === null) {
    const text = computed.includes(name)
      ? t('charts.notComputable')
      : t('charts.noValue')
    return column
      ? { text, numeric: true, noValue: true, differences: [] }
      : emptyCell(t)
  }
  const numeric = typeof value === 'number'
  // The unit of a column is in its header, unless it has several; an
  // attribute's may vary.
  const shown = column && !ownUnit ? '' : unit
  return {
    text: formatValue(value, shown, t),
    exact: numeric ? formatNumber(value) : undefined,
    numeric,
    noValue: false,
    differences: [],
  }
}

/**
 * The attributes of `differs` in which point `i` differs from a matched
 * partner: `<input>.<name>` with another value.
 */
export function differences(
  frame: ChartFrame,
  i: number,
  differs: readonly string[],
  t: TFunction,
): Difference[] {
  const names = new Set([
    ...Object.keys(frame.attributes),
    ...Object.keys(frame.points[i]?.attributes ?? {}),
  ])
  const out: Difference[] = []
  for (const name of differs) {
    const own = pointAttribute(frame, i, name)
    for (const partner of names) {
      if (!partner.endsWith(`.${name}`) || partner === name) continue
      // The partner's name is `<input>.` and the attribute: one more part.
      if (partner.split('.').length !== name.split('.').length + 1) continue
      const other = pointAttribute(frame, i, partner)
      if (JSON.stringify(own?.value) === JSON.stringify(other?.value)) continue
      out.push({
        name,
        value: formatValue(own?.value, own?.unit ?? '', t),
        partner,
        partnerValue: formatValue(other?.value, other?.unit ?? '', t),
      })
    }
  }
  return out
}

function tableOf(
  panel: Panel,
  viz: Table,
  frames: readonly ChartFrame[],
  hasColor: boolean,
  t: TFunction,
): TableModel {
  const across = viz.across
  // A column listed twice (a variable that names one listed already, as
  // `along` of the comparison may) is shown once.
  const listed = [...new Set(viz.columns)].filter((c) => c !== across)
  // A column in one unit has it in its header; in several, each cell
  // shows its own.
  const unitsOf = new Map(
    listed
      .filter((name) => isColumn(frames, name))
      .map((name) => [name, roleUnits(frames, name)]),
  )
  const headerUnit = (name: string) => {
    const units = unitsOf.get(name) ?? []
    return units.length === 1 ? units[0]! : ''
  }
  const own = (name: string) => (unitsOf.get(name)?.length ?? 0) > 1
  const header = (name: string): TableHeader => ({
    key: name,
    name,
    unit: headerUnit(name),
  })
  const groupHeader: TableHeader[] = hasColor
    ? [{ key: '\u0000group', name: t('charts.table.group'), unit: '' }]
    : []
  const mark = (cells: TableCell[], diffs: Difference[], data: number) => {
    for (const d of diffs) {
      const at = listed.indexOf(d.name)
      const target = cells[at >= 0 && !across ? at + data : data]
      target?.differences.push(d)
    }
  }

  if (!across) {
    const rows: TableModel['rows'] = []
    panel.series.forEach((s, f) => {
      for (let i = 0; i < s.frame.points.length; i++) {
        const cells = [
          ...(hasColor ? [{ ...emptyCell(t), text: s.name }] : []),
          ...listed.map((name) => cell(s.frame, i, name, t, own(name), viz.computed)),
        ]
        mark(cells, differences(s.frame, i, viz.differs, t), groupHeader.length)
        rows.push({ key: `${f}:${i}`, cells })
      }
    })
    return {
      id: panel.id,
      title: panel.title,
      headers: [...groupHeader, ...listed.map(header)],
      rows,
    }
  }

  // A pivot: rows by the listed attributes, a set of the listed columns per
  // value of `across`, in the order of first appearance.
  const keys = listed.filter((name) => !isColumn(frames, name))
  const data = listed.filter((name) => isColumn(frames, name))
  const values: { key: string; label: string }[] = []
  type Row = { key: string; cells: TableCell[]; data: Map<string, TableCell[]> }
  // Rows in order, and the rows of each key: a second point for the same
  // row and value of `across` goes into the next row of that key that has
  // none, so no value hides another.
  const rows: Row[] = []
  const byKey = new Map<string, Row[]>()
  for (const s of panel.series) {
    for (let i = 0; i < s.frame.points.length; i++) {
      const a = roleValue(s.frame, i, across)
      const ak = categoryKey(a.value, a.unit)
      if (!values.some((v) => v.key === ak)) {
        values.push({ key: ak, label: formatValue(a.value, a.unit, t) })
      }
      const keyCells = [
        ...(hasColor ? [{ ...emptyCell(t), text: s.name }] : []),
        ...keys.map((name) => cell(s.frame, i, name, t, false, viz.computed)),
      ]
      const rowKey = JSON.stringify([
        hasColor ? s.name : '',
        ...keys.map((name) => {
          const { value, unit } = roleValue(s.frame, i, name)
          return categoryKey(value, unit)
        }),
      ])
      const same = byKey.get(rowKey) ?? []
      byKey.set(rowKey, same)
      let row = same.find((r) => !r.data.has(ak))
      if (!row) {
        row = { key: `${rowKey}\u0000${same.length}`, cells: keyCells, data: new Map() }
        same.push(row)
        rows.push(row)
      }
      const cells = data.map((name) => cell(s.frame, i, name, t, own(name), viz.computed))
      mark(cells, differences(s.frame, i, viz.differs, t), 0)
      row.data.set(ak, cells)
    }
  }
  const headers = [
    ...groupHeader,
    ...keys.map(header),
    ...values.flatMap((v) =>
      data.map((name) => ({
        key: `${v.key}\u0000${name}`,
        name:
          data.length > 1
            ? t('charts.table.pivotColumn', { value: v.label, column: name })
            : v.label,
        unit: headerUnit(name),
      })),
    ),
  ]
  return {
    id: panel.id,
    title: panel.title,
    headers,
    rows: rows.map((row) => ({
      key: row.key,
      cells: [
        ...row.cells,
        ...values.flatMap(
          (v) => row.data.get(v.key) ?? data.map(() => emptyCell(t)),
        ),
      ],
    })),
  }
}

/** The tables of a result: one per panel. */
export function tableModels(
  viz: Table,
  tree: ChartTree,
  t: TFunction,
): TableModel[] {
  const panels = layoutPanels(tree, viz.levels, { t })
  const frames = framesOf(tree)
  const hasColor = viz.levels.slice(0, depthOf(tree)).includes('color')
  return panels.map((p) => tableOf(p, viz, frames, hasColor, t))
}
