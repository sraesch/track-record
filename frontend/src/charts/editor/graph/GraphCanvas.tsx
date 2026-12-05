// The graph of a chart on a canvas (ADR 0024). The only module that
// imports React Flow; GraphView loads it lazily, as its own chunk. What it
// does is also possible in the node list and the forms, which are the
// accessible way: here nodes are moved, resized, connected, disconnected
// (the button on an input's row), selected and removed (the button in
// their head asks first) with the pointer, and selected, moved and removed
// with the keyboard.
import {
  type AriaLabelConfig,
  Controls,
  type Edge as FlowEdge,
  Handle,
  type Node as FlowNode,
  type NodeChangeset,
  type NodeProps,
  NodeResizeControl,
  Position as Side,
  ReactFlow,
  type ReactFlowInstance,
  ResizeControlVariant,
  useInternalNode,
  useUpdateNodeInternals,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  createContext,
  type DragEvent,
  type KeyboardEvent,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { isNodeType, isVisualization, nodeTypeInfo } from '../model/catalogue'
import { connectable, edgesOf, nodeWidths } from '../model/graph'
import type { NodeType, Position } from '../model/types'
import { nodeDragType } from '../NodeList'
import { nodeIcons } from '../nodeIcons'
import type { GraphViewProps } from './GraphView'
import { NodeBody, newInput } from './NodeBody'
import { NodeEditingProvider } from './NodeEditing'
import { NodeId } from './NodeId'
import { NodeRemove } from './NodeRemove'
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

/** Sets the width of a node; `undefined` sizes it to its content again. */
const ResizeContext = createContext<(id: string, width: number | undefined) => void>(() => {})

/**
 * A node: its type, id, remove button and output in the head, and its body with a row
 * per input and its settings (NodeBody).
 */
function ChartNode({ id, data, selected }: NodeProps<ChartFlowNode>) {
  const { t } = useTranslation()
  const resize = useContext(ResizeContext)
  // The width set by a resize (the spec's, or while dragging); the width
  // React Flow passes to nodes is the measured one.
  const width = useInternalNode<ChartFlowNode>(id)?.width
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
      data-resized={width === undefined ? undefined : true}
      style={width === undefined ? undefined : { width }}
    >
      <div className="tr-editor-node-head">
        <Icon size={14} aria-hidden />
        <span className="tr-editor-node-type">{data.typeLabel}</span>
        <NodeId id={data.id} />
        <NodeRemove id={data.id} />
        {!isVisualization(data.type) && data.type !== 'source' && (
          <Handle type="source" position={Side.Right} />
        )}
      </div>
      {data.problems > 0 && (
        <span className="tr-editor-node-problems" title={data.problemLabel}>
          {data.problems}
        </span>
      )}
      <NodeBody
        id={data.id}
        outputHandle={<Handle type="source" position={Side.Right} />}
        handle={(name) => (
          <Handle
            type="target"
            position={Side.Left}
            {...(name === undefined ? {} : { id: name })}
          />
        )}
      />
      {/* Its right edge resizes a node; a double click sizes it to its
          content again (nopan: the canvas does not zoom on it). */}
      <span
        className="tr-editor-node-resize-area nopan"
        title={t('chartEditor.graph.resize')}
        onDoubleClick={() => resize(data.id, undefined)}
      >
        <NodeResizeControl
          className="tr-editor-node-resize"
          variant={ResizeControlVariant.Line}
          position="right"
          resizeDirection="horizontal"
          minWidth={nodeWidths.min}
          maxWidth={nodeWidths.max}
        />
      </span>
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
  onResize,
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
          position: { x: node.position?.x ?? 0, y: node.position?.y ?? 0 },
          ...(node.position?.width === undefined ? {} : { width: node.position.width }),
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
  // React Flow moves and resizes nodes while they are dragged; the spec
  // gets the position or the width when the drag ends.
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
      // Only a drag that changed the width counts: a click on the edge
      // also ends a resize.
      if (change.type === 'dimensions' && change.resizing === false) {
        const width = nodes.find((n) => n.id === change.id)?.width
        const before = spec.nodes.find((n) => n.id === change.id)?.position?.width
        if (width !== undefined && width !== before) onResize(change.id, width)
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
        <ResizeContext.Provider value={onResize}>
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
        </ResizeContext.Provider>
      </NodeEditingProvider>
    </section>
  )
}
