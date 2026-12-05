import { observeElementRect, useVirtualizer } from '@tanstack/react-virtual'
import type { TFunction } from 'i18next'
import { ChevronRight } from 'lucide-react'
import { type CSSProperties, type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Spinner } from '../../../ui'
import { formatValue, keyLabel } from '../../render/labels'
import { ExcludedNote, RunFailed, Running } from '../../run/ChartRunView'
import {
  type AttrJson,
  type ChartColumn,
  keyTarget,
  type NamedAttribute,
  partKey,
  pendingParts,
  type Row,
} from './treeModel'
import type { PreviewTree } from './usePreviewTree'

/** Height of a row in pixels; every row of the tree is one line. */
export const rowHeight = 26
/** Rows drawn above and below the ones in view. */
const overscan = 12
/** The height assumed for a scroller without layout (jsdom, a hidden pane). */
const fallbackHeight = 600

/**
 * Measures the scroller as the virtualizer does, but gives a scroller that
 * has no height yet a screen's worth, so that rows are drawn without layout.
 */
const observeRect: typeof observeElementRect = (instance, onRect) =>
  observeElementRect(instance, (rect) =>
    onRect(rect.height > 0 ? rect : { width: rect.width, height: fallbackHeight }),
  )

/**
 * What a node that is not a visualization produces (docs/rest/chart-spec.md,
 * "Frames, points and groups"), as a tree (WAI-ARIA tree view): groups by
 * their keys, frames named by what sets them apart, their attributes and
 * points, on all runs. Only the rows in view are drawn, and only the parts
 * of the output that they show are loaded (ADR 0027).
 */
export function TreePreview({ tree }: { tree: PreviewTree }) {
  const { t } = useTranslation()
  if (tree.pending) return <Running progress={tree.progress} />
  if (tree.error) return <RunFailed error={tree.error as Error} onRetry={() => tree.retry()} />
  if (tree.rows.length === 0) {
    return <p className="ui-text ui-secondary">{t('chartEditor.preview.empty')}</p>
  }
  return (
    <div className="tr-preview-tree">
      <Rows tree={tree} />
      {tree.excluded && <ExcludedNote excluded={tree.excluded} />}
    </div>
  )
}

function Rows({ tree }: { tree: PreviewTree }) {
  const { t } = useTranslation()
  const { rows, open } = tree
  const list = useRef<HTMLDivElement>(null)
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  const [margin, setMargin] = useState(0)
  const [focused, setFocused] = useState<string>()
  // Set when the keyboard moves the focus, so the row gets the DOM focus.
  const moved = useRef(false)

  // The tree scrolls with the dock it sits in; alone (in tests), with the
  // box around it.
  useLayoutEffect(() => {
    const element = list.current
    setScroller(element?.closest<HTMLElement>('.tr-dock-body') ?? element?.parentElement ?? null)
  }, [])
  // Where the rows start within the scroller (the values form is above).
  useLayoutEffect(() => {
    if (!scroller || !list.current) return
    const top =
      list.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    if (Math.abs(top - margin) > 0.5) setMargin(top)
  }, [scroller, rows.length, margin])

  // The virtualizer changes in place; the compiler leaves this component
  // unmemoized, which it is meant to be.
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller,
    estimateSize: () => rowHeight,
    getItemKey: (index) => rows[index]!.id,
    overscan,
    scrollMargin: margin,
    observeElementRect: observeRect,
  })
  const items = virtualizer.getVirtualItems()
  const first = items[0]?.index ?? 0
  const last = items.at(-1)?.index ?? -1

  // Load what the rows in view wait for, once scrolling stops.
  const { load } = tree
  const scrolling = virtualizer.isScrolling
  useEffect(() => {
    if (scrolling) return
    load(pendingParts(rows.slice(first, last + 1)))
  }, [rows, first, last, scrolling, load])

  // The row that takes the tab: the focused one while it is drawn,
  // otherwise the first one drawn.
  const index = rows.findIndex((r) => r.id === focused)
  const drawn = index >= first && index <= last
  const tabRow = drawn ? focused : rows[first]?.id

  useEffect(() => {
    if (!moved.current || focused === undefined || !drawn) return
    moved.current = false
    list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(focused)}"]`)?.focus()
  }, [focused, drawn])

  const onKey = (event: KeyboardEvent, row: Row) => {
    const target = keyTarget(event.key, rows, row.id, open)
    if (!target) return
    event.preventDefault()
    if (target.toggle !== undefined) tree.toggle(target.toggle)
    if (target.focus !== undefined) {
      moved.current = true
      setFocused(target.focus)
      const at = rows.findIndex((r) => r.id === target.focus)
      if (at >= 0) virtualizer.scrollToIndex(at, { align: 'auto' })
    }
  }

  return (
    <div
      ref={list}
      role="tree"
      aria-label={t('chartEditor.preview.tree')}
      className="tr-tree"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {items.map((item) => {
        const row = rows[item.index]!
        return (
          <RowItem
            key={item.key}
            row={row}
            open={open.has(row.id)}
            tabbable={row.id === tabRow}
            top={item.start - margin}
            tree={tree}
            onFocus={() => setFocused(row.id)}
            onKey={(event) => onKey(event, row)}
          />
        )
      })}
    </div>
  )
}

function RowItem({
  row,
  open,
  tabbable,
  top,
  tree,
  onFocus,
  onKey,
}: {
  row: Row
  open: boolean
  tabbable: boolean
  top: number
  tree: PreviewTree
  onFocus: () => void
  onKey: (event: KeyboardEvent) => void
}) {
  const isOpen = row.expandable && open
  const style = { transform: `translateY(${top}px)`, '--tr-tree-level': row.depth } as CSSProperties
  return (
    <div
      role="treeitem"
      data-row={row.id}
      aria-level={row.depth + 1}
      aria-posinset={row.pos}
      aria-setsize={row.size}
      aria-expanded={row.expandable ? isOpen : undefined}
      tabIndex={tabbable ? 0 : -1}
      className="tr-tree-row"
      data-kind={row.kind}
      style={style}
      onFocus={onFocus}
      onKeyDown={onKey}
      onClick={() => {
        onFocus()
        if (row.expandable) tree.toggle(row.id)
      }}
    >
      <span className="tr-tree-chevron" aria-hidden data-open={isOpen || undefined}>
        {row.expandable && <ChevronRight size={14} />}
      </span>
      <RowLabel row={row} tree={tree} />
    </div>
  )
}

function RowLabel({ row, tree }: { row: Row; tree: PreviewTree }) {
  const { t } = useTranslation()
  switch (row.kind) {
    case 'group': {
      const key = keyLabel(row.group.key, t) || t('chartEditor.preview.noKey')
      return (
        <>
          <span className="tr-tree-name tr-tree-key" title={key}>
            {key}
          </span>{' '}
          <span className="tr-tree-meta">
            {row.group.groups > 0
              ? t('chartEditor.preview.groups', { count: row.group.groups })
              : t('chartEditor.preview.frames', { count: row.group.frame_count })}
          </span>
        </>
      )
    }
    case 'shared':
      return (
        <>
          <span className="tr-tree-name">{t('chartEditor.preview.shared', { count: row.frames })}</span>{' '}
          <span className="tr-tree-meta">
            {t('chartEditor.preview.attributeCount', { count: row.attributes.length })}
          </span>
        </>
      )
    case 'frame': {
      const text = attributeText(row.named, t)
      return (
        <>
          <span className="tr-tree-name">{t('chartEditor.preview.frameName', { n: row.frame.index + 1 })}</span>{' '}
          {text && (
            <span className="tr-tree-detail ui-code" title={text}>
              {text}
            </span>
          )}{' '}
          <span className="tr-tree-meta">
            {t('chartEditor.preview.pointCount', { count: row.frame.points })}
            {row.frame.input ? ` · ${t('chartEditor.preview.input', { input: row.frame.input })}` : ''}
          </span>
        </>
      )
    }
    case 'attributes':
      return (
        <>
          <span className="tr-tree-name">{t('chartEditor.preview.attributes')}</span>{' '}
          <span className="tr-tree-meta">
            {t('chartEditor.preview.attributeCount', { count: row.attributes.length })}
          </span>
        </>
      )
    case 'points':
      return (
        <>
          <span className="tr-tree-name">{t('chartEditor.preview.pointsTitle')}</span>{' '}
          <span className="tr-tree-meta">{t('chartEditor.preview.pointCount', { count: row.count })}</span>
        </>
      )
    case 'attribute':
      return (
        <span className="tr-tree-attribute">
          <span className="ui-code">{row.attribute.name}</span> <span>{value(row.attribute.attribute, t)}</span>
        </span>
      )
    case 'pointsHeader':
      return (
        <span className="tr-tree-cells tr-tree-head">
          {row.columns.map((c) => (
            <span key={c.name}>{columnName(c, t)}</span>
          ))}
        </span>
      )
    case 'point':
      return (
        <span className="tr-tree-cells">
          {row.point.values.map((v, i) => (
            <span key={i}>{formatValue(v ?? null, '', t, { exact: true })}</span>
          ))}
          {row.point.attributes && Object.keys(row.point.attributes).length > 0 && (
            <span className="tr-tree-detail ui-code">{attributeText(named(row.point.attributes), t)}</span>
          )}
        </span>
      )
    case 'pending': {
      if (tree.errors.has(partKey(row.part))) {
        return (
          <span className="tr-tree-failed">
            {t('chartEditor.preview.partFailed')}{' '}
            <button
              type="button"
              className="ui-btn-link"
              tabIndex={-1}
              onClick={(event) => {
                event.stopPropagation()
                tree.retry(row.part)
              }}
            >
              {t('chartEditor.preview.retry')}
            </button>
          </span>
        )
      }
      return (
        <span className="tr-tree-pending ui-secondary">
          <Spinner size={12} /> {t('chartEditor.preview.loading')}
        </span>
      )
    }
  }
}

function named(attributes: Record<string, AttrJson>): NamedAttribute[] {
  return Object.keys(attributes)
    .sort()
    .map((name) => ({ name, attribute: attributes[name]! }))
}

function columnName(c: ChartColumn, t: TFunction): string {
  return c.unit ? t('common.valueWithUnit', { value: c.name, unit: c.unit }) : c.name
}

function value(a: AttrJson, t: TFunction): string {
  return formatValue(a.value, a.unit ?? '', t, { exact: true })
}

function attributeText(attributes: readonly NamedAttribute[], t: TFunction): string {
  return attributes
    .map((a) => t('charts.keyPart', { name: a.name, value: value(a.attribute, t) }))
    .join(t('charts.keySeparator'))
}
