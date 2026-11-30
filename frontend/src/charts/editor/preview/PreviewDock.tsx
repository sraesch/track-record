import { ChevronDown, ChevronUp } from 'lucide-react'
import { type KeyboardEvent, type PointerEvent, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../../../ui'
import { findNode } from '../model/graph'
import type { EditorSpec } from '../model/types'
import { type Checked, Preview } from './Preview'

type Props = {
  spec: EditorSpec
  node: string | undefined
  checked: Checked
}

const minHeight = 120
const startHeight = 340
/** Room the dock leaves for the canvas above it. */
const canvasRoom = 160
const step = 24
/** What the dock's body needs besides the chart (padding, the "Partial" line). */
const chrome = 72

/**
 * The preview of the selected node, docked below the canvas. It can be
 * collapsed, and resized by dragging its top edge or with the arrow keys
 * on it.
 */
export function PreviewDock({ spec, node, checked }: Props) {
  const { t } = useTranslation()
  const titleId = useId()
  const bodyId = useId()
  const [open, setOpen] = useState(true)
  const [height, setHeight] = useState(startHeight)
  const dock = useRef<HTMLElement>(null)
  const drag = useRef<{ y: number; height: number }>(undefined)

  /** The tallest the dock may be: the canvas keeps some room. */
  const maxHeight = () => {
    const area = dock.current?.parentElement?.clientHeight ?? 0
    return Math.max(minHeight, area > 0 ? area - canvasRoom : 720)
  }
  const resize = (next: number) => setHeight(Math.round(Math.min(maxHeight(), Math.max(minHeight, next))))

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!open) return
    // No text is selected while the edge is dragged.
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { y: event.clientY, height }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) resize(drag.current.height + drag.current.y - event.clientY)
  }
  const onPointerUp = () => {
    drag.current = undefined
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowUp') resize(height + step)
    else if (event.key === 'ArrowDown') resize(height - step)
    else if (event.key === 'Home') resize(minHeight)
    else if (event.key === 'End') resize(maxHeight())
    else return
    event.preventDefault()
  }

  const target = node === undefined ? undefined : findNode(spec, node)
  return (
    <section ref={dock} className="tr-dock" aria-labelledby={titleId} data-open={open || undefined}>
      {open && (
        <div
          className="tr-dock-resize"
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a focusable separator resizes (WAI-ARIA window splitter); <hr> cannot be one
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('chartEditor.preview.resize')}
          aria-controls={bodyId}
          aria-valuenow={height}
          aria-valuemin={minHeight}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        />
      )}
      <header className="tr-dock-head">
        <h2 id={titleId} className="tr-dock-title">
          {t('chartEditor.preview.title')}
        </h2>
        {target && (
          <span className="ui-text ui-secondary tr-dock-node">
            {t('chartEditor.nodeTitle', { type: t(`chartEditor.types.${target.type}`), id: target.id })}
          </span>
        )}
        <IconButton
          icon={open ? ChevronDown : ChevronUp}
          label={open ? t('chartEditor.preview.collapse') : t('chartEditor.preview.expand')}
          aria-expanded={open}
          aria-controls={bodyId}
          size="sm"
          onClick={() => setOpen((o) => !o)}
        />
      </header>
      <div id={bodyId} className="tr-dock-body" style={{ height }} hidden={!open}>
        {open && (
          <Preview spec={spec} node={node} checked={checked} height={Math.max(160, height - chrome)} />
        )}
      </div>
    </section>
  )
}
