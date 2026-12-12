import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AttachmentMeta } from '../../api/client'
import { AttachmentThumbnail } from '../../attachments/AttachmentThumbnail'
import { attachmentKind, mediaType } from '../../attachments/kind'
import { metadataEntries } from '../../attachments/metadata'
import { formatBytes } from '../../format'
import './attachments.css'

/** Entries of the metadata a card shows; the dialog shows all. */
const maxEntries = 6
/** The width of the card (as in the CSS) and its distance to the marker. */
const cardWidth = 220
const gap = 16

/**
 * What the marker of an attachment under the mouse shows: a picture of an
 * image, the file name and its metadata. Mouse only: the list of
 * attachments next to the chart opens the same file from the keyboard.
 */
export function AttachmentMarkerCard({
  attachment,
  left,
}: {
  attachment: AttachmentMeta
  /** Where the mouse is, from the left of the chart. */
  left: number
}) {
  const { t } = useTranslation()
  const entries = metadataEntries(attachment.metadata, t).slice(0, maxEntries)
  // Beside the marker, at the top of the chart: left of it where there is
  // room, as the tooltip of the axis goes to the right of the mouse.
  const before = left > cardWidth + gap
  return (
    <div
      className="tr-chart-attachment-card"
      style={before ? { left: left - gap - cardWidth } : { left: left + gap }}
      aria-hidden
    >
      {attachmentKind(attachment) === 'image' ? (
        <AttachmentThumbnail attachment={attachment} size="large" />
      ) : (
        <FileText aria-hidden className="tr-chart-attachment-icon" />
      )}
      <div className="tr-chart-attachment-name small">{attachment.file_name}</div>
      <div className="small ui-secondary">
        {t('attachments.info', {
          type: mediaType(attachment.content_type),
          size: formatBytes(attachment.size_bytes),
        })}
      </div>
      {entries.length > 0 && (
        <ul className="tr-chart-attachment-metadata">
          {entries.map((e) => (
            <li key={e.key} className="small ui-secondary">
              {t('attachments.metadataEntry', e)}
            </li>
          ))}
        </ul>
      )}
      <div className="small ui-secondary">{t('attachments.clickToOpen')}</div>
    </div>
  )
}
