import { TextField } from '@graphite/react'
import { type DragEvent, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Chip } from '../../ui'
import { nodesHeading } from './editorState'
import { families, isVisualization, nodeTypeInfo, nodeTypes } from './model/catalogue'
import type { EditorSpec, NodeType } from './model/types'
import { nodeIcons } from './nodeIcons'

/** What a type of the palette carries while it is dragged onto the canvas. */
export const nodeDragType = 'application/x-track-record-node'

type Props = {
  spec: EditorSpec
  selected: string | undefined
  problemCounts: Readonly<Record<string, number>>
  onSelect: (id: string | undefined) => void
  onAdd: (type: NodeType) => void
}

/**
 * The left panel of the editor: the nodes of the graph as a list, and the
 * palette of node types that adds one (ADR 0024: with the forms, the
 * accessible way to build a chart). A type is added on a click, or dragged
 * onto the canvas; a new node reads the selected one. The search narrows
 * both.
 */
export function NodeList({ spec, selected, problemCounts, onSelect, onAdd }: Props) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const addHeading = useId()
  const needle = query.trim().toLowerCase()
  const matches = (...texts: string[]) =>
    needle === '' || texts.some((text) => text.toLowerCase().includes(needle))
  const typeLabel = (type: NodeType) => t(`chartEditor.types.${type}`)

  const shownNodes = spec.nodes.filter((node) => matches(node.id, typeLabel(node.type)))
  const groups = families
    .map((family) => ({
      family,
      types: nodeTypes.filter(
        (type) =>
          nodeTypeInfo(type).family === family &&
          matches(typeLabel(type), t(`chartEditor.families.${family}`)),
      ),
    }))
    .filter((group) => group.types.length > 0)

  const reads = selected && spec.nodes.find((n) => n.id === selected)
  // A visualization is read by nothing: the new node stands alone.
  const hint =
    reads && !isVisualization(reads.type)
      ? t('chartEditor.addNodeAfter', { id: reads.id })
      : t('chartEditor.addNodeHelp')

  const startDrag = (event: DragEvent<HTMLButtonElement>, type: NodeType) => {
    event.dataTransfer.setData(nodeDragType, type)
    event.dataTransfer.effectAllowed = 'copy'
  }

  return (
    <div className="tr-palette">
      <TextField
        className="tr-palette-search"
        label={t('chartEditor.findNode')}
        hideLabel
        placeholder={t('chartEditor.findNode')}
        icon="search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
      />
      <div className="tr-palette-scroll">
        <section className="tr-palette-section" aria-labelledby={nodesHeading}>
          <h2 id={nodesHeading} className="tr-palette-heading" tabIndex={-1}>
            {t('chartEditor.nodes')}
          </h2>
          {spec.nodes.length === 0 ? (
            <p className="ui-text ui-secondary">{t('chartEditor.emptyGraph')}</p>
          ) : shownNodes.length === 0 ? (
            <p className="ui-text ui-secondary">{t('chartEditor.noNodeMatches')}</p>
          ) : (
            <ul className="tr-palette-list">
              {shownNodes.map((node) => {
                const problems = problemCounts[node.id] ?? 0
                const Icon = nodeIcons[node.type]
                return (
                  <li key={node.id}>
                    <button
                      type="button"
                      className="tr-palette-item tr-palette-node"
                      data-family={nodeTypeInfo(node.type).family}
                      aria-pressed={node.id === selected}
                      onClick={() => onSelect(node.id === selected ? undefined : node.id)}
                    >
                      <Icon size={14} aria-hidden className="tr-palette-icon" />
                      <span className="ui-code tr-palette-id">{node.id}</span>
                      <span className="ui-secondary tr-palette-type">{typeLabel(node.type)}</span>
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

        <section className="tr-palette-section" aria-labelledby={addHeading}>
          <h2 id={addHeading} className="tr-palette-heading">
            {t('chartEditor.addNode')}
          </h2>
          {groups.length === 0 && (
            <p className="ui-text ui-secondary">{t('chartEditor.noTypeMatches')}</p>
          )}
          {groups.map(({ family, types }) => (
            <div key={family}>
              <h3 className="tr-palette-family">
                {t(`chartEditor.families.${family}`)}
              </h3>
              <ul className="tr-palette-list">
                {types.map((type) => {
                  const Icon = nodeIcons[type]
                  return (
                    <li key={type}>
                      <button
                        type="button"
                        className="tr-palette-item"
                        data-family={family}
                        draggable
                        onDragStart={(event) => startDrag(event, type)}
                        onClick={() => onAdd(type)}
                        aria-label={t('chartEditor.addType', { type: typeLabel(type) })}
                        title={t(`chartEditor.typeHelp.${type}`)}
                      >
                        <Icon size={14} aria-hidden className="tr-palette-icon" />
                        {typeLabel(type)}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </section>
      </div>
      <p className="tr-palette-hint" aria-live="polite">
        {hint}
      </p>
    </div>
  )
}
