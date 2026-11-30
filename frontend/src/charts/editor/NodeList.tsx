import { useTranslation } from 'react-i18next'
import { Chip, Select } from '../../ui'
import { families, isVisualization, nodeTypeInfo, nodeTypes } from './model/catalogue'
import { nodesHeading } from './editorState'
import type { EditorSpec, NodeType } from './model/types'

type Props = {
  spec: EditorSpec
  selected: string | undefined
  problemCounts: Readonly<Record<string, number>>
  onSelect: (id: string | undefined) => void
  onAdd: (type: NodeType) => void
}

/**
 * The nodes of the graph as a list, and adding one (ADR 0024: with the
 * forms, the accessible way to build a chart). A new node reads the
 * selected one.
 */
export function NodeList({ spec, selected, problemCounts, onSelect, onAdd }: Props) {
  const { t } = useTranslation()
  const byFamily = families.flatMap((family) =>
    nodeTypes
      .filter((type) => nodeTypeInfo(type).family === family)
      .map((type) => ({
        value: type,
        label: t('chartEditor.addOption', {
          family: t(`chartEditor.families.${family}`),
          type: t(`chartEditor.types.${type}`),
        }),
      })),
  )
  return (
    <section className="tr-editor-nodes" aria-labelledby={nodesHeading}>
      <h2 id={nodesHeading} className="title-3 ui-heading" tabIndex={-1}>
        {t('chartEditor.nodes')}
      </h2>
      <Select<string>
        label={t('chartEditor.addNode')}
        value=""
        onChange={(type) => type && onAdd(type as NodeType)}
        options={[{ value: '', label: t('chartEditor.addNodePlaceholder') }, ...byFamily]}
        help={
          // A visualization is read by nothing: the new node stands alone.
          selected && !isVisualization(spec.nodes.find((n) => n.id === selected)?.type ?? 'table')
            ? t('chartEditor.addNodeAfter', { id: selected })
            : t('chartEditor.addNodeHelp')
        }
      />
      {spec.nodes.length === 0 ? (
        <p className="ui-text ui-secondary">{t('chartEditor.emptyGraph')}</p>
      ) : (
        <ul className="tr-editor-node-list">
          {spec.nodes.map((node) => {
            const problems = problemCounts[node.id] ?? 0
            return (
              <li key={node.id}>
                <button
                  type="button"
                  className="tr-editor-node-button"
                  aria-pressed={node.id === selected}
                  onClick={() => onSelect(node.id === selected ? undefined : node.id)}
                >
                  <span className="ui-code">{node.id}</span>
                  <span className="ui-secondary">{t(`chartEditor.types.${node.type}`)}</span>
                  {problems > 0 && (
                    <Chip tone="danger">{t('chartEditor.problemCount', { count: problems })}</Chip>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
