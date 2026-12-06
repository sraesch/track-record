import type { CSSProperties } from 'react'

const width = 440
const gap = 12
const margin = 8

/**
 * Where the panel goes: beside `anchor` (the dialog or field it belongs
 * to), on the right if it fits, else on the left, else over it at the
 * right edge of the window. Top aligned with the anchor, inside the window.
 */
export function sidePosition(
  anchor: Pick<DOMRect, 'top' | 'left' | 'right'>,
  viewport: { width: number; height: number },
): CSSProperties {
  const top = Math.max(margin, Math.min(anchor.top, viewport.height - margin - 320))
  const left =
    viewport.width - anchor.right >= width + gap + margin
      ? anchor.right + gap
      : anchor.left >= width + gap + margin
        ? anchor.left - gap - width
        : Math.max(margin, viewport.width - margin - width)
  return { top, left, width, maxHeight: viewport.height - top - margin }
}
