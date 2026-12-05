import { ChevronRight } from 'lucide-react'
import {
  createContext,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Table } from '../../../ui'
import type { ChartFrame, ChartTree } from '../../render/data'
import { formatValue, keyLabel } from '../../render/labels'
import {
  attributeId,
  buildTree,
  childrenOf,
  hasChildren,
  initiallyOpen,
  keyTarget,
  type NamedAttribute,
  pointsShown,
  type TreeNode,
  visibleRows,
} from './treeModel'

type TreeState = {
  open: ReadonlySet<string>
  focused: string | undefined
  /** A key pressed on the focused row. */
  key: (event: KeyboardEvent<HTMLLIElement>) => void
  toggle: (id: string) => void
  focus: (id: string) => void
  register: (id: string, element: HTMLLIElement | null) => void
}

const TreeContext = createContext<TreeState | null>(null)

function useTree(): TreeState {
  const state = useContext(TreeContext)
  if (!state) throw new Error('TreeContext missing')
  return state
}

/**
 * What a node that is not a visualization produces (docs/rest/chart-spec.md,
 * "Frames, points and groups"), as a tree (WAI-ARIA tree view): groups by
 * their keys, frames named by what sets them apart, their attributes and
 * points. Attributes that every frame below a level shares are shown once
 * there. The first path is open at first.
 */
export function TreePreview({ tree }: { tree: ChartTree }) {
  const { t } = useTranslation()
  const nodes = useMemo(() => buildTree(tree), [tree])
  const [open, setOpen] = useState(() => initiallyOpen(nodes))
  const [focused, setFocused] = useState<string>()
  const elements = useRef(new Map<string, HTMLLIElement>())
  // Set when the keyboard moves the focus, so the row gets the DOM focus.
  const moved = useRef(false)
  const rows = useMemo(() => visibleRows(nodes, open), [nodes, open])
  // The row that takes the tab: the focused one while it is shown.
  const current = rows.some((r) => r.id === focused) ? focused : rows[0]?.id

  useEffect(() => {
    if (!moved.current || current === undefined) return
    moved.current = false
    elements.current.get(current)?.focus()
  }, [current])

  const state: TreeState = {
    open,
    focused: current,
    key: (event) => {
      const target = keyTarget(event.key, rows, current, open)
      if (!target) return
      event.preventDefault()
      if (target.toggle !== undefined) state.toggle(target.toggle)
      if (target.focus !== undefined) {
        moved.current = true
        setFocused(target.focus)
      }
    },
    toggle: (id) =>
      setOpen((o) => {
        const next = new Set(o)
        if (!next.delete(id)) next.add(id)
        return next
      }),
    focus: setFocused,
    register: (id, element) => {
      if (element) elements.current.set(id, element)
      else elements.current.delete(id)
    },
  }

  const frames = tree.frames ?? []
  const groups = tree.groups ?? []
  if (groups.length === 0 && frames.length === 0) {
    return <p className="ui-text ui-secondary">{t('chartEditor.preview.empty')}</p>
  }

  return (
    <div className="tr-preview-tree">
      <p className="ui-text ui-secondary">
        {groups.length > 0
          ? t('chartEditor.preview.groups', { count: groups.length })
          : t('chartEditor.preview.frames', { count: frames.length })}
      </p>
      <TreeContext.Provider value={state}>
        <ul role="tree" aria-label={t('chartEditor.preview.tree')} className="tr-tree">
          {nodes.map((node) => (
            <NodeItem key={node.id} node={node} level={1} />
          ))}
        </ul>
      </TreeContext.Provider>
    </div>
  )
}

function NodeItem({ node, level }: { node: TreeNode; level: number }) {
  const { t } = useTranslation()
  if (node.kind === 'more') {
    return (
      <li role="none" className="tr-tree-more ui-text ui-secondary" style={indent(level)}>
        {t('chartEditor.preview.more', { count: node.count })}
      </li>
    )
  }
  return (
    <Item id={node.id} level={level} expandable={hasChildren(node)} label={<NodeLabel node={node} />}>
      {(node.kind === 'shared' || node.kind === 'attributes') &&
        node.attributes.map((a) => <AttributeItem key={a.name} id={attributeId(node, a.name)} attribute={a} level={level + 1} />)}
      {node.kind === 'points' && (
        <li role="none" className="tr-tree-points" style={indent(level + 1)}>
          <Points frame={node.frame} n={node.n} />
        </li>
      )}
      {childrenOf(node).map((child) => (
        <NodeItem key={child.id} node={child} level={level + 1} />
      ))}
    </Item>
  )
}

/** The padding that indents a row of `level`. */
function indent(level: number) {
  return { '--tr-tree-level': level - 1 } as CSSProperties
}

function Item({
  id,
  level,
  expandable,
  label,
  children,
}: {
  id: string
  level: number
  expandable: boolean
  label: ReactNode
  children?: ReactNode
}) {
  const tree = useTree()
  const labelId = useId()
  const isOpen = expandable && tree.open.has(id)
  return (
    <li
      ref={(element) => tree.register(id, element)}
      role="treeitem"
      aria-level={level}
      aria-expanded={expandable ? isOpen : undefined}
      aria-labelledby={labelId}
      tabIndex={tree.focused === id ? 0 : -1}
      className="tr-tree-item"
      onFocus={(event) => {
        if (event.target === event.currentTarget) tree.focus(id)
      }}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget) tree.key(event)
      }}
      onClick={(event) => {
        // Only a click on the own row, not on a row or table below it.
        const row = (event.target as Element).closest('.tr-tree-row')
        if (row?.parentElement !== event.currentTarget) return
        tree.focus(id)
        if (expandable) tree.toggle(id)
      }}
    >
      <div id={labelId} className="tr-tree-row" style={indent(level)}>
        <span className="tr-tree-chevron" aria-hidden data-open={isOpen || undefined}>
          {expandable && <ChevronRight size={14} />}
        </span>
        {label}
      </div>
      {isOpen && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a group of a WAI-ARIA tree
        <ul role="group" className="tr-tree-group" style={indent(level)}>
          {children}
        </ul>
      )}
    </li>
  )
}

function NodeLabel({ node }: { node: Exclude<TreeNode, { kind: 'more' }> }) {
  const { t } = useTranslation()
  switch (node.kind) {
    case 'group': {
      const key = keyLabel(node.group.key, t) || t('chartEditor.preview.noKey')
      return (
        <>
          <span className="tr-tree-name tr-tree-key" title={key}>
            {key}
          </span>{' '}
          <span className="tr-tree-meta">
            {node.groups > 0
              ? t('chartEditor.preview.groups', { count: node.groups })
              : t('chartEditor.preview.frames', { count: node.frames })}
          </span>
        </>
      )
    }
    case 'shared':
      return (
        <>
          <span className="tr-tree-name">{t('chartEditor.preview.shared', { count: node.frames })}</span>{' '}
          <span className="tr-tree-meta">{t('chartEditor.preview.attributeCount', { count: node.attributes.length })}</span>
        </>
      )
    case 'frame':
      return (
        <>
          <span className="tr-tree-name">{t('chartEditor.preview.frameName', { n: node.n })}</span>
          {' '}
          {node.named.length > 0 && (
            <span className="tr-tree-detail ui-code" title={attributeText(node.named, t)}>
              {attributeText(node.named, t)}
            </span>
          )}
          <span className="tr-tree-meta">
            {t('chartEditor.preview.pointCount', { count: node.frame.points.length })}
            {node.frame.input ? ` · ${t('chartEditor.preview.input', { input: node.frame.input })}` : ''}
          </span>
        </>
      )
    case 'attributes':
      return (
        <>
          <span className="tr-tree-name">{t('chartEditor.preview.attributes')}</span>{' '}
          <span className="tr-tree-meta">{t('chartEditor.preview.attributeCount', { count: node.attributes.length })}</span>
        </>
      )
    case 'points':
      return (
        <>
          <span className="tr-tree-name">{t('chartEditor.preview.pointsTitle')}</span>{' '}
          <span className="tr-tree-meta">{t('chartEditor.preview.pointCount', { count: node.frame.points.length })}</span>
        </>
      )
  }
}

function value(a: NamedAttribute['attribute'], t: TFunction): string {
  return formatValue(a.value, a.unit ?? '', t, { exact: true })
}

function attributeText(attributes: readonly NamedAttribute[], t: TFunction): string {
  return attributes
    .map((a) => t('charts.keyPart', { name: a.name, value: value(a.attribute, t) }))
    .join(t('charts.keySeparator'))
}

function AttributeItem({ id, attribute, level }: { id: string; attribute: NamedAttribute; level: number }) {
  const { t } = useTranslation()
  return (
    <Item
      id={id}
      level={level}
      expandable={false}
      label={
        <span className="tr-tree-attribute">
          <span className="ui-code">{attribute.name}</span>{' '}
          <span>{value(attribute.attribute, t)}</span>
        </span>
      }
    />
  )
}

function More({ shown, total }: { shown: number; total: number }) {
  const { t } = useTranslation()
  if (total <= shown) return null
  return <p className="ui-text ui-secondary">{t('chartEditor.preview.more', { count: total - shown })}</p>
}

function Points({ frame, n }: { frame: ChartFrame; n: number }) {
  const { t } = useTranslation()
  // Attributes of points are shown where some point has its own.
  const pointAttributes = [
    ...new Set(frame.points.flatMap((p) => Object.keys(p.attributes ?? {}))),
  ].sort()
  return (
    <div className="tr-tree-table">
      <Table aria-label={t('chartEditor.preview.points', { n })}>
        <thead>
          <tr>
            {frame.columns.map((c) => (
              <th key={c.name} className="g-r">
                {c.unit ? t('common.valueWithUnit', { value: c.name, unit: c.unit }) : c.name}
              </th>
            ))}
            {pointAttributes.map((name) => (
              <th key={name}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {frame.points.slice(0, pointsShown).map((point, index) => (
            <tr key={index}>
              {frame.columns.map((c, i) => (
                <td key={c.name} className="g-r">
                  {formatValue(point.values[i] ?? null, '', t, { exact: true })}
                </td>
              ))}
              {pointAttributes.map((name) => {
                const a = point.attributes?.[name] ?? frame.attributes[name]
                return <td key={name}>{a ? value(a, t) : ''}</td>
              })}
            </tr>
          ))}
        </tbody>
      </Table>
      <More shown={pointsShown} total={frame.points.length} />
    </div>
  )
}
