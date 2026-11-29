import { ArrowLeftRight } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Table, Tooltip } from '../../ui'
import type { ChartTree } from './data'
import type { Table as TableSettings } from './spec'
import { type TableCell, tableModels } from './table'

/** A table of a chart run (ADR 0022): one per panel. */
export function ChartTable({
  viz,
  tree,
  label,
}: {
  viz: TableSettings
  tree: ChartTree
  /** What the table shows, for screen readers. */
  label: string
}) {
  const { t } = useTranslation()
  const tables = useMemo(() => tableModels(viz, tree, t), [viz, tree, t])
  return (
    <div className="tr-charts-tables">
      {tables.map((table) => (
        <figure key={table.id} className="tr-charts-panel">
          {table.title && (
            <figcaption className="title-3">{table.title}</figcaption>
          )}
          <Table
            framed
            density="compact"
            aria-label={[label, table.title].filter(Boolean).join(', ')}
          >
            <thead>
              <tr>
                {table.headers.map((h) => (
                  <th key={h.key} className="tr-charts-head">
                    <span>{h.name}</span>
                    <span className="tr-charts-unit">{h.unit || ' '}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.key}>
                  {row.cells.map((cell, i) => (
                    <td key={i} className={cell.numeric ? 'g-r' : undefined}>
                      <Cell cell={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>
        </figure>
      ))}
    </div>
  )
}

function Cell({ cell }: { cell: TableCell }) {
  const { t } = useTranslation()
  const text = cell.noValue ? (
    <span className="tr-charts-no-value">{cell.text}</span>
  ) : (
    <span title={cell.exact}>{cell.text}</span>
  )
  if (cell.differences.length === 0) return text
  const hint = cell.differences
    .map((d) =>
      t('charts.table.differs', {
        name: d.name,
        value: d.value,
        partner: d.partner,
        partnerValue: d.partnerValue,
      }),
    )
    .join(t('charts.table.differsSeparator'))
  return (
    <span className="tr-charts-differs">
      {text}
      <Tooltip title={hint} labels>
        <span
          className="tr-charts-differs-mark"
          // Focusable, so the hint also shows for the keyboard.
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
        >
          <ArrowLeftRight size={12} aria-hidden />
        </span>
      </Tooltip>
    </span>
  )
}
