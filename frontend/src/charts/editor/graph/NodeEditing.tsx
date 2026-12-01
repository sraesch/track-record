// What the nodes on the canvas need to edit their settings (FR-23,
// ADR 0024): the spec and what validation found, and the dialog in which a
// setting that a node only summarizes is edited. Kept apart from React
// Flow, so that the node body is tested without the canvas.
import { type ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog } from '../../../ui'
import { FormContext, type FormContextValue } from '../forms/FormContext'
import { inputShape } from '../forms/options'
import { Setting } from '../forms/Setting'
import { nodeTypeInfo, type SectionName, type SettingName } from '../model/catalogue'
import { findNode, setSetting, setSettings, settingsOf } from '../model/graph'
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
  const [editing, setEditing] = useState<{ node: string; setting: SettingName }>()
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
