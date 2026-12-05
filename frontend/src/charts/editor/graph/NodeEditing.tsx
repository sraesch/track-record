// What the nodes on the canvas need to edit their settings (FR-23,
// ADR 0024): the spec and what validation found, the dialog in which a
// setting that a node only summarizes is edited, and the one that asks
// before a node is removed. Kept apart from React Flow, so that the node
// body is tested without the canvas; the dialogs are outside the nodes, so
// their clicks and keys do not reach React Flow.
import { type ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../../../pages/ConfirmDialog'
import { Button, Dialog } from '../../../ui'
import { nodesHeading } from '../editorState'
import { FormContext, type FormContextValue } from '../forms/FormContext'
import { inputShape } from '../forms/options'
import { Setting } from '../forms/Setting'
import { nodeTypeInfo, type SectionName, type SettingName } from '../model/catalogue'
import { findNode, removeNode, setSetting, setSettings, settingsOf } from '../model/graph'
import { NodeEditingContext, type NodeEditingProps, type NodeEditingValue } from './nodeEditingContext'

const sectionKey = (node: string, section: SectionName) => `${node}\u0000${section}`

/**
 * Provides the editing to the nodes and shows the dialog of a setting.
 * Which sections are open is kept only while the editor is open.
 */
export function NodeEditingProvider({
  spec,
  shapes,
  problems,
  names,
  onChange,
  children,
}: NodeEditingProps & { children: ReactNode }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState<{ node: string; setting: SettingName }>()
  const [removing, setRemoving] = useState<string>()
  const [open, setOpenState] = useState<Readonly<Record<string, boolean>>>({})
  const value = useMemo(
    (): NodeEditingValue => ({
      spec,
      shapes,
      problems,
      names,
      onChange,
      edit: (node, setting) => setEditing({ node, setting }),
      isOpen: (node, section) => open[sectionKey(node, section)],
      setOpen: (node, section, next) =>
        setOpenState((current) => ({ ...current, [sectionKey(node, section)]: next })),
      remove: setRemoving,
    }),
    [spec, shapes, problems, names, onChange, open],
  )
  return (
    <NodeEditingContext.Provider value={value}>
      {children}
      {editing && (
        <SettingDialog
          {...{ spec, shapes, problems, names, onChange }}
          node={editing.node}
          setting={editing.setting}
          onClose={() => setEditing(undefined)}
        />
      )}
      <ConfirmDialog
        open={removing !== undefined}
        title={t('chartEditor.node.removeTitle', { id: removing })}
        confirmLabel={t('chartEditor.node.remove')}
        destructive
        onClose={() => setRemoving(undefined)}
        onConfirm={() => {
          // The editor drops the selection of a node that is gone.
          if (removing !== undefined) onChange(removeNode(spec, removing))
          setRemoving(undefined)
          // The button that asked is gone with its node: as after a
          // removal in the form, the focus goes to the list of nodes.
          requestAnimationFrame(() => document.getElementById(nodesHeading)?.focus())
        }}
      >
        <p className="ui-text">{t('chartEditor.node.removeText', { id: removing })}</p>
      </ConfirmDialog>
    </NodeEditingContext.Provider>
  )
}

/** One setting of a node in a dialog: the field of the node's form. */
function SettingDialog({
  spec,
  shapes,
  problems,
  names,
  onChange,
  node: id,
  setting,
  onClose,
}: NodeEditingProps & { node: string; setting: SettingName; onClose: () => void }) {
  const { t } = useTranslation()
  const node = findNode(spec, id)
  const own = problems.get(id) ?? []
  const input = node ? inputShape(node, shapes) : undefined
  const context: FormContextValue = {
    node: id,
    type: node?.type,
    problems: own,
    input,
    variables: spec.variables ?? [],
    names,
  }
  const field = node ? nodeTypeInfo(node.type).fields.find((f) => f.name === setting) : undefined
  if (!node || !field) return null
  return (
    <Dialog
      open
      size="md"
      title={t('chartEditor.node.dialogTitle', {
        setting: t(`chartEditor.settings.${setting}`),
        id,
      })}
      onClose={onClose}
      actions={
        <Button variant="primary" onClick={onClose}>
          {t('common.close')}
        </Button>
      }
    >
      <FormContext.Provider value={context}>
        <div className="tr-editor-form">
          <Setting
            field={field}
            settings={settingsOf(node)}
            set={(name, value) => onChange(setSetting(spec, id, name, value))}
            setAll={(change) => onChange(setSettings(spec, id, change))}
            problems={own}
            input={input}
          />
        </div>
      </FormContext.Provider>
    </Dialog>
  )
}
