import { useMemo, useState } from 'react'
import type { AttachmentMeta } from '../../api/client'
import type { ChartEvents } from '../EChart'
import { AttachmentMarkerCard } from './AttachmentMarkerCard'
import { markerAttachmentId } from './markers'

/**
 * The mouse on the markers of attachments of a chart (ADR 0030): a card of
 * the attachment while the mouse is on its marker, and a click opens it.
 * Give `onEvents` and `overlay` to `<Chart>`. `find` and `open` should not
 * change on every render.
 */
export function useAttachmentMarkers(
  find: (id: string) => AttachmentMeta | undefined,
  open: (attachment: AttachmentMeta) => void,
) {
  const [hover, setHover] = useState<{
    attachment: AttachmentMeta
    left: number
  } | null>(null)
  const onEvents = useMemo<ChartEvents>(() => {
    const attachmentOf = (event: Parameters<NonNullable<ChartEvents['click']>>[0]) => {
      const id = markerAttachmentId(event)
      return id === undefined ? undefined : find(id)
    }
    return {
      mouseover: (event) => {
        const attachment = attachmentOf(event)
        if (attachment) {
          setHover({
            attachment,
            left: event.event?.offsetX ?? 0,
          })
        }
      },
      mouseout: (event) => {
        if (markerAttachmentId(event) !== undefined) setHover(null)
      },
      click: (event) => {
        const attachment = attachmentOf(event)
        if (attachment) {
          setHover(null)
          open(attachment)
        }
      },
    }
  }, [find, open])
  const overlay = hover && <AttachmentMarkerCard {...hover} />
  return { onEvents, overlay }
}
