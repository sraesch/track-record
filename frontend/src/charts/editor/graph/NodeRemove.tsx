// The button in the head of a node on the canvas that removes it (FR-23,
// ADR 0024), after asking (NodeEditing). It does what the remove button of
// the node's form does. Kept apart from React Flow, so it is tested in
// jsdom.
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../../../ui'
import { useNodeEditing } from './nodeEditingContext'

export function NodeRemove({ id }: { id: string }) {
  const { t } = useTranslation()
  const { remove } = useNodeEditing()
  return (
    <IconButton
      // nodrag, nokey: a click does not start a drag, and Delete or
      // Backspace on the button is not the node's own key.
      className="tr-editor-node-remove nodrag nokey"
      size="sm"
      icon={Trash2}
      label={t('chartEditor.removeNode', { id })}
      onClick={() => remove(id)}
    />
  )
}
