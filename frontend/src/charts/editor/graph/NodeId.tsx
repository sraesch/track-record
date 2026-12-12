// The id of a node in its head on the canvas (FR-23, ADR 0024): a button
// that turns into a field, so a node is renamed where it is. It does what
// the id field of the node's form does: the nodes that read it follow, and
// the node stays selected. Kept apart from React Flow, so it is tested in
// jsdom.
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { idProblem, renameNode } from '../model/graph'
import { useNodeEditing } from './nodeEditingContext'

export function NodeId({ id }: { id: string }) {
  const { t } = useTranslation()
  const { spec, onChange } = useNodeEditing()
  const [text, setText] = useState<string>()
  const errorId = useId()
  if (text === undefined) {
    return (
      <button
        type="button"
        className="tr-editor-node-id nodrag nokey"
        title={t('chartEditor.node.rename', { id })}
        aria-label={t('chartEditor.node.rename', { id })}
        onClick={() => setText(id)}
      >
        {id}
      </button>
    )
  }
  const problem = idProblem(spec, id, text)
  const commit = () => {
    if (problem === undefined && text !== id) onChange(renameNode(spec, id, text), text)
    setText(undefined)
  }
  return (
    <>
      <input
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the field opens on a click that asks for it
        autoFocus
        className="tr-editor-node-id tr-node-control nodrag nokey"
        type="text"
        value={text}
        size={Math.max(text.length, 6)}
        aria-label={t('chartEditor.id')}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? errorId : undefined}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setText(event.target.value)}
        onFocus={(event) => event.target.select()}
        // An id that cannot be taken is dropped when the field is left;
        // Enter keeps the field open until it can.
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            if (problem === undefined) commit()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            setText(undefined)
          }
        }}
      />
      {problem && (
        <span id={errorId} className="tr-node-sr-only" role="alert">
          {t(`chartEditor.idProblem.${problem}`)}
        </span>
      )}
    </>
  )
}
