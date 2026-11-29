// The table (ADR 0022, "Visualizations"; FR-16, FR-24): one row per point
// with the listed columns and attributes. `across` pivots an attribute
// into columns; `differs` marks where an attribute differs from the same
// attribute of a matched partner (`sut.id` and `b.sut.id`). No value is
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
  roleUnit,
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
): TableCell {
  const { value, unit } = roleValue(frame, i, name)
  const column = roleSource(frame, name).kind === 'column'
  if (value === null) {
    return column
      ? { text: t('charts.noValue'), numeric: true, noValue: true, differences: [] }
      : emptyCell(t)
  }
  const numeric = typeof value === 'number'
  // The unit of a column is in its header; an attribute's may vary.
  const shown = column ? '' : unit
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
  const listed = viz.columns.filter((c) => c !== across)
  const header = (name: string): TableHeader => ({
    key: name,
    name,
    unit: isColumn(frames, name) ? roleUnit(frames, name) : '',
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
          ...listed.map((name) => cell(s.frame, i, name, t)),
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
  const rows = new Map<
    string,
    { cells: TableCell[]; data: Map<string, TableCell[]> }
  >()
  for (const s of panel.series) {
    for (let i = 0; i < s.frame.points.length; i++) {
      const a = roleValue(s.frame, i, across)
      const ak = categoryKey(a.value)
      if (!values.some((v) => v.key === ak)) {
        values.push({ key: ak, label: formatValue(a.value, a.unit, t) })
      }
      const keyCells = [
        ...(hasColor ? [{ ...emptyCell(t), text: s.name }] : []),
        ...keys.map((name) => cell(s.frame, i, name, t)),
      ]
      const rowKey = JSON.stringify([
        hasColor ? s.name : '',
        ...keys.map((name) => categoryKey(roleValue(s.frame, i, name).value)),
      ])
      let row = rows.get(rowKey)
      if (!row) {
        row = { cells: keyCells, data: new Map() }
        rows.set(rowKey, row)
      }
      const cells = data.map((name) => cell(s.frame, i, name, t))
      mark(cells, differences(s.frame, i, viz.differs, t), 0)
      // A second point for the same row and value would hide the first:
      // it gets a row of its own.
      if (row.data.has(ak)) {
        row = { cells: keyCells, data: new Map() }
        rows.set(`${rowKey}\u0000${rows.size}`, row)
      }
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
        unit: roleUnit(frames, name),
      })),
    ),
  ]
  return {
    id: panel.id,
    title: panel.title,
    headers,
    rows: [...rows.entries()].map(([key, row]) => ({
      key,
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
