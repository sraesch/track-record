import { useTranslation } from 'react-i18next'
import { Disclosure, Table } from '../../../ui'
import { formatValue, keyLabel } from '../../render/labels'
import type { ChartFrame, ChartTree } from '../../render/data'

/** Points shown per frame; the rest are counted. */
export const pointsShown = 20
/** Frames shown per group; the rest are counted. */
export const framesShown = 20

/**
 * What a node that is not a visualization produces (docs/rest/chart-spec.md,
 * "Frames, points and groups"): groups with their keys, frames with their
 * attributes, columns and the first points.
 */
export function TreePreview({ tree }: { tree: ChartTree }) {
  const { t } = useTranslation()
  const groups = tree.groups ?? []
  const frames = tree.frames ?? []
  if (groups.length === 0 && frames.length === 0) {
    return <p className="ui-text ui-secondary">{t('chartEditor.preview.empty')}</p>
  }
  return <Level tree={tree} depth={0} />
}

function Level({ tree, depth }: { tree: ChartTree; depth: number }) {
  const { t } = useTranslation()
  const groups = tree.groups ?? []
  const frames = tree.frames ?? []
  if (groups.length > 0) {
    return (
      <div className="tr-editor-tree">
        <p className="ui-text ui-secondary">{t('chartEditor.preview.groups', { count: groups.length })}</p>
        {groups.slice(0, framesShown).map((group, index) => (
          <Disclosure
            key={index}
            level={depth === 0 ? 3 : 4}
            defaultOpen={index === 0 && depth < 2}
            summary={keyLabel(group.key, t) || t('chartEditor.preview.noKey')}
          >
            <Level tree={group.tree} depth={depth + 1} />
          </Disclosure>
        ))}
        <More shown={framesShown} total={groups.length} />
      </div>
    )
  }
  return (
    <div className="tr-editor-tree">
      <p className="ui-text ui-secondary">{t('chartEditor.preview.frames', { count: frames.length })}</p>
      {frames.slice(0, framesShown).map((frame, index) => (
        <Frame key={index} frame={frame} n={index + 1} />
      ))}
      <More shown={framesShown} total={frames.length} />
    </div>
  )
}

function More({ shown, total }: { shown: number; total: number }) {
  const { t } = useTranslation()
  if (total <= shown) return null
  return <p className="ui-text ui-secondary">{t('chartEditor.preview.more', { count: total - shown })}</p>
}

function Frame({ frame, n }: { frame: ChartFrame; n: number }) {
  const { t } = useTranslation()
  const attributes = Object.entries(frame.attributes)
  // Attributes of points are shown where some point has its own.
  const pointAttributes = [
    ...new Set(frame.points.flatMap((p) => Object.keys(p.attributes ?? {}))),
  ].sort()
  return (
    <div className="tr-editor-frame">
      <p className="ui-text">
        <strong>{t('chartEditor.preview.frame', { n, count: frame.points.length })}</strong>
        {frame.input ? ` · ${t('chartEditor.preview.input', { input: frame.input })}` : ''}
      </p>
      {attributes.length > 0 && (
        <dl className="tr-editor-attributes">
          {attributes.map(([name, a]) => (
            <div key={name}>
              <dt className="ui-code">{name}</dt>
              <dd>{formatValue(a.value, a.unit ?? '', t, { exact: true })}</dd>
            </div>
          ))}
        </dl>
      )}
      {frame.points.length > 0 && (
        <div className="tr-editor-points">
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
                    return (
                      <td key={name}>{a ? formatValue(a.value, a.unit ?? '', t, { exact: true }) : ''}</td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </Table>
          <More shown={pointsShown} total={frame.points.length} />
        </div>
      )}
    </div>
  )
}
