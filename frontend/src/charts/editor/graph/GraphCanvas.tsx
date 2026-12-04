// The graph of a chart on a canvas (ADR 0024). The only module that
// imports React Flow; GraphView loads it lazily, as its own chunk. What it
// does is also possible in the node list and the forms, which are the
// accessible way: here nodes are moved, connected, selected and removed
// with the pointer, and selected, moved and removed with the keyboard.
import {
  type AriaLabelConfig,
  Controls,
  type Edge as FlowEdge,
  Handle,
  type Node as FlowNode,
  type NodeChangeset,
  type NodeProps,
  Position as Side,
  ReactFlow,
  type ReactFlowInstance,
  useUpdateNodeInternals,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { type DragEvent, type KeyboardEvent, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isNodeType, isVisualization, nodeTypeInfo } from '../model/catalogue'
import { connectable, edgesOf } from '../model/graph'
import type { NodeType, Position } from '../model/types'
import { nodeDragType } from '../NodeList'
import { nodeIcons } from '../nodeIcons'
import type { GraphViewProps } from './GraphView'
import { NodeBody, newInput } from './NodeBody'
import { NodeEditingProvider } from './NodeEditing'
import { NodeId } from './NodeId'
import './graph.css'

type NodeData = {
  id: string
  type: NodeType
  typeLabel: string
  problems: number
  problemLabel: string
  inputs: string[]
}

type ChartFlowNode = FlowNode<NodeData, 'chart'>

/**
 * A node: its type, id and output in the head, and its body with a row
 * per input and its settings (NodeBody).
 */
function ChartNode({ data, selected }: NodeProps<ChartFlowNode>) {
  const info = nodeTypeInfo(data.type)
  const Icon = nodeIcons[data.type]
  // Handles of match inputs come and go with the rows.
  const update = useUpdateNodeInternals()
  const inputsKey = data.inputs.join(',')
  useEffect(() => update(data.id), [update, data.id, inputsKey])
  return (
    <div
      className="tr-editor-node"
      data-family={info.family}
      data-selected={selected || undefined}
      data-invalid={data.problems > 0 || undefined}
    >
      <div className="tr-editor-node-head">
        <Icon size={14} aria-hidden />
        <span className="tr-editor-node-type">{data.typeLabel}</span>
        <NodeId id={data.id} />
        {!isVisualization(data.type) && <Handle type="source" position={Side.Right} />}
      </div>
      {data.problems > 0 && (
        <span className="tr-editor-node-problems" title={data.problemLabel}>
          {data.problems}
        </span>
      )}
      <NodeBody
        id={data.id}
        handle={(name) => (
          <Handle
            type="target"
            position={Side.Left}
            {...(name === undefined ? {} : { id: name })}
          />
        )}
      />
    </div>
  )
}

const nodeTypes = { chart: ChartNode }

export function GraphCanvas({
  spec,
  selected,
  problemCounts,
  onSelect,
  onMove,
  onConnect,
  onRemove,
  onDrop,
  label,
  shapes,
  problems,
  names,
  onChange,
}: GraphViewProps) {
  const { t } = useTranslation()
  const [flow, setFlow] = useState<ReactFlowInstance<ChartFlowNode>>()
  const fromSpec = useMemo(
    (): ChartFlowNode[] =>
      spec.nodes.map((node) => {
        const problems = problemCounts[node.id] ?? 0
        const typeLabel = t(`chartEditor.types.${node.type}`)
        return {
          id: node.id,
          type: 'chart',
          position: node.position ?? { x: 0, y: 0 },
          selected: node.id === selected,
          ariaLabel: t('chartEditor.graph.nodeLabel', { id: node.id, type: typeLabel, count: problems }),
          data: {
            id: node.id,
            type: node.type,
            typeLabel,
            problems,
            problemLabel: t('chartEditor.problemCount', { count: problems }),
            inputs: Object.keys(node.inputs ?? {}).sort(),
          },
        }
      }),
    [spec.nodes, selected, problemCounts, t],
  )
  // React Flow moves nodes while they are dragged; the spec gets the
  // position when the move ends.
  const [nodes, setNodes] = useState(fromSpec)
  const [seen, setSeen] = useState(fromSpec)
  if (seen !== fromSpec) {
    setSeen(fromSpec)
    setNodes(fromSpec)
  }

  const edges = useMemo(
    (): FlowEdge[] =>
      edgesOf(spec).map((edge) => ({
        id: `${edge.from}->${edge.to}:${edge.input ?? ''}`,
        source: edge.from,
        target: edge.to,
        // The rows of a match name its inputs.
        ...(edge.input ? { targetHandle: edge.input } : {}),
        focusable: false,
        selectable: false,
        deletable: false,
      })),
    [spec],
  )

  const onNodesChange = (changes: NodeChangeset<ChartFlowNode>) => {
    setNodes((current) => changes.applyTo(current))
    const list = changes.toArray()
    for (const change of list) {
      if (change.type === 'position' && change.position && !change.dragging) {
        onMove(change.id, change.position as Position)
      }
    }
    // A click on another node unselects the old one and selects the new
    // one in one batch; Escape on a node only unselects it.
    const picked = list.find((c) => c.type === 'select' && c.selected)
    if (picked) onSelect(picked.id)
    else if (list.some((c) => c.type === 'select' && !c.selected && c.id === selected)) {
      onSelect(undefined)
    }
  }

  // Delete removes the focused node, and only while the focus is on the
  // node itself: React Flow's own delete key listens on the whole page,
  // where Backspace in a button of the forms, or in a field of a node,
  // would remove the selected node.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Delete' && event.key !== 'Backspace') return
    const node = event.target as HTMLElement
    if (!node.classList.contains('react-flow__node')) return
    const id = node.getAttribute('data-id')
    if (id) {
      event.preventDefault()
      onRemove(id)
    }
  }

  // A node type dragged from the palette is added where it is dropped.
  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!onDrop || !event.dataTransfer.types.includes(nodeDragType)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const onDropType = (event: DragEvent<HTMLDivElement>) => {
    const type = event.dataTransfer.getData(nodeDragType)
    if (!onDrop || !flow || !isNodeType(type)) return
    event.preventDefault()
    const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })
    onDrop(type, { x: Math.round(at.x), y: Math.round(at.y) })
  }

  const ariaLabelConfig: Partial<AriaLabelConfig> = {
    'node.a11yDescription.default': t('chartEditor.graph.nodeHelp'),
    'node.a11yDescription.keyboardDisabled': t('chartEditor.graph.nodeHelp'),
    'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }) =>
      t('chartEditor.graph.moved', { direction, x, y }),
    'edge.a11yDescription.default': t('chartEditor.graph.edgeHelp'),
    'controls.ariaLabel': t('chartEditor.graph.controls'),
    'controls.zoomIn.ariaLabel': t('chartEditor.graph.zoomIn'),
    'controls.zoomOut.ariaLabel': t('chartEditor.graph.zoomOut'),
    'controls.fitView.ariaLabel': t('chartEditor.graph.fitView'),
    'controls.interactive.ariaLabel': t('chartEditor.graph.interactive'),
    'handle.ariaLabel': t('chartEditor.graph.handle'),
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- keys of the focused node inside
    <section className="tr-editor-canvas" aria-label={label} onKeyDown={onKeyDown}>
      <NodeEditingProvider
        spec={spec}
        shapes={shapes}
        problems={problems}
        names={names}
        onChange={onChange}
      >
        <ReactFlow<ChartFlowNode>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onInit={setFlow}
          onDragOver={onDragOver}
          onDrop={onDropType}
          onPaneClick={() => onSelect(undefined)}
          onConnect={(connection) =>
            onConnect(
              connection.source,
              connection.target,
              connection.targetHandle && connection.targetHandle !== newInput
                ? connection.targetHandle
                : undefined,
            )
          }
          isValidConnection={(connection) =>
            connectable(spec, connection.source, connection.target)
          }
          deleteKeyCode={null}
          multiSelectionKeyCode={null}
          selectionKeyCode={null}
          nodesFocusable
          edgesFocusable={false}
          // The page scrolls over the canvas; Cmd or Ctrl with the wheel,
          // pinching and the controls zoom.
          zoomOnScroll={false}
          preventScrolling={false}
          fitView
          fitViewOptions={{ maxZoom: 1 }}
          minZoom={0.2}
          ariaLabelConfig={ariaLabelConfig}
        >
          <Controls showInteractive={false} />
        </ReactFlow>
      </NodeEditingProvider>
    </section>
  )
}
