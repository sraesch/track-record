import { Image } from 'lucide-react'
import { useState } from 'react'
import type { AttachmentMeta } from '../api/client'
import { attachmentContentUrl, maxThumbnailBytes } from './kind'
import './attachments.css'

/**
 * A small preview of an image attachment, loaded once it scrolls into
 * view. Very large images (and ones that fail to load) get an icon.
 * Decorative: the link around it is named after the file.
 */
export function AttachmentThumbnail({
  attachment,
  size = 'small',
}: {
  attachment: AttachmentMeta
  /** Small in lists, large on the card of a marker on a chart. */
  size?: 'small' | 'large'
}) {
  const [failed, setFailed] = useState(false)
  const className =
    size === 'large'
      ? 'tr-attachments-thumb tr-attachments-thumb-large'
      : 'tr-attachments-thumb'
  if (failed || attachment.size_bytes > maxThumbnailBytes) {
    return (
      <div className={className}>
        <Image aria-hidden />
      </div>
    )
  }
  return (
    <img
      className={className}
      src={attachmentContentUrl(attachment.id)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  )
}
